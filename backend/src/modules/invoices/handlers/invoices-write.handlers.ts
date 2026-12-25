import { Request, Response } from 'express';
import { Prisma, InvoiceStatus } from '@prisma/client';
import prisma from '../../../database/prisma';
import { sanitizeForLog } from '../../../common/middleware/error-handler';
import {
  executeWithIdempotency,
  extractIdempotencyKeyHeader,
  IdempotencyValidationError,
} from '../../../common/utils/idempotency';
import { parsePositiveInt } from '../../../common/utils/validation';
import {
  validateCreateInvoiceInput,
  validatePaymentUpdateInput,
} from '../invoices.validator';
import { emitActivityEvent } from '../../notifications/notifications.socket';

// =========================================================================
// 2. BQL LẬP BIỂU PHÍ ĐỊNH KỲ THÁNG MỚI
// POST /api/invoices
// =========================================================================
export async function createInvoiceHandler(req: Request, res: Response) {
  try {
    const validation = validateCreateInvoiceInput(req.body);
    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const {
      roomId,
      normalizedMonth,
      managementFee,
      parkingFee,
      waterFee,
      otherFee,
      totalAmount,
      dueDate,
    } = validation.parsed;

    // 1. Kiểm tra căn hộ có tồn tại trong hệ thống hay không
    const room = await prisma.room.findUnique({
      where: { id: roomId },
    });

    if (!room) {
      return res.status(404).json({
        success: false,
        data: null,
        message: `Không tìm thấy căn hộ với mã ID: ${roomId}.`,
      });
    }

    // 2. Kiểm tra trùng lặp: một phòng trong 1 tháng chỉ được có 1 hóa đơn
    const existing = await prisma.invoice.findUnique({
      where: {
        roomId_month: {
          roomId,
          month: normalizedMonth,
        },
      },
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        data: null,
        message: `Căn hộ ${room.roomNumber} đã được lập hóa đơn cho tháng ${normalizedMonth} rồi! Vui lòng không tạo trùng lặp.`,
      });
    }

    // 3. Ghi vào database và bắt lỗi Unique Constraint P2002 nếu xảy ra Race Condition
    try {
      const newInvoice = await prisma.invoice.create({
        data: {
          roomId,
          month: normalizedMonth,
          managementFee,
          parkingFee,
          waterFee,
          otherFee,
          totalAmount,
          paidAmount: new Prisma.Decimal(0),
          dueDate,
          status: InvoiceStatus.UNPAID,
        },
        include: { room: true },
      });

      try {
        emitActivityEvent(
          { roomId: newInvoice.roomId },
          {
            id: `invoice-${newInvoice.id}`,
            type: 'INVOICE_CREATED',
            title: `Hóa đơn mới tháng ${normalizedMonth}`,
            description: `Phòng ${room.roomNumber} · Tổng tiền: ${Number(newInvoice.totalAmount).toLocaleString('vi-VN')} ₫`,
            createdAt: newInvoice.createdAt ? new Date(newInvoice.createdAt).toISOString() : new Date().toISOString(),
            actorUserId: req.user?.id ?? null,
            targetPathByRole: {
              RESIDENT: '/resident/invoices',
            },
          }
        );
      } catch {
        // Non-blocking activity emission
      }

      res.status(201).json({
        success: true,
        data: newInvoice,
        message: `Lập hóa đơn phí dịch vụ tháng ${normalizedMonth} cho phòng ${room.roomNumber} thành công.`,
      });
    } catch (err: any) {
      if (err.code === 'P2002' || err.message?.includes('Unique constraint') || err.message?.includes('P2002')) {
        return res.status(409).json({
          success: false,
          data: null,
          message: `Đã tồn tại hóa đơn cho phòng ${room.roomNumber} trong tháng ${normalizedMonth} (Vi phạm ràng buộc chống trùng lặp).`,
        });
      }
      throw err;
    }
  } catch (error: any) {
    console.error('[Invoices Controller Error - POST /]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi lập hóa đơn. Vui lòng thử lại sau.',
    });
  }
}

// =========================================================================
// 5. BQL CẬP NHẬT TRẠNG THÁI THANH TOÁN & GHI NHẬN GIAO DỊCH
// PUT /api/invoices/:id/status
// =========================================================================
export async function updateInvoicePaymentHandler(req: Request, res: Response) {
  try {
    const idempotencyKey = extractIdempotencyKeyHeader(req.headers['idempotency-key']);

    const invoiceId = parsePositiveInt(req.params.id);
    if (!invoiceId) {
      return res.status(400).json({
        success: false,
        data: null,
        message: 'Mã hóa đơn (id) không hợp lệ.',
      });
    }

    const validation = validatePaymentUpdateInput(req.body);
    if (!validation.isValid || !validation.parsed) {
      return res.status(400).json({
        success: false,
        data: null,
        message: validation.errors.join('; '),
      });
    }

    const { status, paymentMethod, paidAmount, transactionCode, note } = validation.parsed;
    const actingUserId = req.user!.id;

    const idempotentOutcome = await executeWithIdempotency({
      userId: actingUserId,
      endpoint: `PUT /api/invoices/${invoiceId}/status`,
      idempotencyKey,
      requestPayload: {
        invoiceId,
        status: status ?? null,
        paymentMethod,
        paidAmount: paidAmount ? paidAmount.toString() : null,
        transactionCode,
        note,
      },
      runInTransaction: async (tx) => {
        try {
          await tx.$queryRaw`SELECT "id" FROM "Invoice" WHERE "id" = ${invoiceId} FOR UPDATE`;
        } catch (lockError: any) {
          console.error('[Invoices Controller - Concurrency Lock Error]:', sanitizeForLog(String(lockError?.message || lockError)));
          throw new Error('LOCK_FAILED: Không thể thiết lập khóa an toàn cho hóa đơn. Vui lòng thử lại.');
        }

        const invoice = await tx.invoice.findUnique({
          where: { id: invoiceId },
          include: { room: true },
        });

        if (!invoice) {
          return {
            statusCode: 404,
            persistIdempotency: false,
            body: {
              success: false,
              data: null,
              message: 'Không tìm thấy hóa đơn cần cập nhật thanh toán.',
            },
          };
        }

        const totalAmount = new Prisma.Decimal(invoice.totalAmount);
        const currentPaid = new Prisma.Decimal(invoice.paidAmount || 0);
        const remainingAmount = Prisma.Decimal.max(new Prisma.Decimal(0), totalAmount.minus(currentPaid));

        // 1. Kiểm tra trạng thái chuyển đổi hợp lệ
        if (status === InvoiceStatus.PARTIALLY_PAID) {
          throw new Error('PARTIAL_PAYMENT_NOT_ALLOWED: Không hỗ trợ thanh toán một phần. Hóa đơn bắt buộc phải thanh toán toàn bộ trong 1 lần.');
        }
        if (status === InvoiceStatus.UNPAID && currentPaid.greaterThan(0)) {
          throw new Error('INVALID_TRANSITION: Không thể chuyển trạng thái về UNPAID khi hóa đơn đã có khoản thanh toán được ghi nhận.');
        }

        // 2. Chống ghi nhận trùng mã giao dịch ngân hàng trên TOÀN HỆ THỐNG (cross-invoice protection)
        if (transactionCode) {
          const duplicateTx = await tx.payment.findFirst({
            where: { transactionCode },
            select: { id: true, invoiceId: true },
          });
          if (duplicateTx) {
            throw new Error(
              duplicateTx.invoiceId === invoiceId
                ? `DUPLICATE_TRANSACTION_CODE: Mã giao dịch [${transactionCode}] đã được ghi nhận cho hóa đơn này.`
                : `DUPLICATE_TRANSACTION_CODE: Mã giao dịch [${transactionCode}] đã được sử dụng cho một hóa đơn khác.`
            );
          }
        }

        // 3. Kiểm tra hóa đơn đã thanh toán đủ 100%
        if (remainingAmount.isZero() && paidAmount && !paidAmount.isZero()) {
          throw new Error('ALREADY_PAID: Hóa đơn này đã được thanh toán đầy đủ 100%. Không thể nộp thêm tiền.');
        }

        // 4. Chặn thanh toán vượt quá số tiền còn lại (Overpayment Prevention)
        if (paidAmount && paidAmount.greaterThan(remainingAmount)) {
          throw new Error(
            `OVERPAYMENT: Số tiền thanh toán (${paidAmount.toString()} VND) vượt quá số tiền còn lại cần nộp (${remainingAmount.toString()} VND).`
          );
        }

        // 5. Nếu BQL chọn đánh dấu PAID mà không nhập paidAmount, tự động bù đủ số tiền còn lại
        let effectivePaidAmount = paidAmount;
        if (!effectivePaidAmount && status === InvoiceStatus.PAID && remainingAmount.greaterThan(0)) {
          effectivePaidAmount = remainingAmount;
        }

        // 5B. BẮT BUỘC THANH TOÁN ĐỦ 1 LẦN (Không cho phép thanh toán một phần)
        if (effectivePaidAmount && effectivePaidAmount.lessThan(remainingAmount)) {
          throw new Error(
            `PARTIAL_PAYMENT_NOT_ALLOWED: Không hỗ trợ thanh toán một phần. Vui lòng thanh toán đủ toàn bộ số tiền còn lại (${remainingAmount.toString()} VND) trong 1 lần.`
          );
        }

        const paymentIncrement =
          effectivePaidAmount && !effectivePaidAmount.isZero()
            ? effectivePaidAmount
            : new Prisma.Decimal(0);
        const newPaidAmount = currentPaid.plus(paymentIncrement);

        // 6. Tính trạng thái kế toán duy nhất hợp lệ từ newPaidAmount & totalAmount (chỉ còn UNPAID hoặc PAID)
        const calculatedStatus: InvoiceStatus = newPaidAmount.isZero()
          ? InvoiceStatus.UNPAID
          : InvoiceStatus.PAID;

        // Từ chối nghiêm ngặt nếu client gửi status mâu thuẫn với tổng tiền thanh toán thực tế
        if (status && status !== calculatedStatus) {
          throw new Error(
            `STATUS_MISMATCH: Trạng thái yêu cầu (${status}) không khớp với tổng tiền đã thanh toán (${newPaidAmount.toString()} / ${totalAmount.toString()} VND; trạng thái hợp lệ là ${calculatedStatus}).`
          );
        }

        if (!paymentIncrement.isZero()) {
          await tx.payment.create({
            data: {
              invoiceId,
              amount: paymentIncrement,
              paymentMethod,
              transactionCode,
              note,
            },
          });
        }

        const updatedInvoice = await tx.invoice.update({
          where: { id: invoiceId },
          data: {
            status: calculatedStatus,
            paidAmount: newPaidAmount,
          },
          include: {
            room: true,
            payments: { orderBy: [{ paidAt: 'desc' }, { id: 'desc' }] },
          },
        });

        return {
          statusCode: 200,
          body: {
            success: true,
            data: updatedInvoice,
            message: 'Cập nhật trạng thái thanh toán và ghi nhận giao dịch thành công.',
          },
        };
      },
    });

    if (idempotentOutcome.replayed) {
      res.setHeader?.('Idempotency-Replayed', 'true');
    } else if (idempotentOutcome.retryAfterSeconds) {
      res.setHeader?.('Retry-After', String(idempotentOutcome.retryAfterSeconds));
    }

    if (!idempotentOutcome.replayed && idempotentOutcome.statusCode === 200) {
      try {
        const inv = (idempotentOutcome.body as any)?.data;
        if (inv?.id && inv?.roomId) {
          const roomLabel = inv.room?.roomNumber ? `Phòng ${inv.room.roomNumber}` : 'Căn hộ';
          const monthLabel = inv.month ? ` kỳ ${inv.month}` : '';
          const latestPayment = Array.isArray(inv.payments) ? inv.payments[0] : null;
          const statusLabel =
            inv.status === InvoiceStatus.PAID
              ? 'Đã hoàn thành thanh toán'
              : inv.status === InvoiceStatus.PARTIALLY_PAID
              ? 'Thanh toán một phần'
              : 'Chưa thanh toán';
          const paymentIso = latestPayment?.paidAt
            ? new Date(latestPayment.paidAt).toISOString()
            : new Date().toISOString();
          const formattedAmount = latestPayment?.amount
            ? Number(latestPayment.amount).toLocaleString('vi-VN')
            : null;
          emitActivityEvent(
            { roomId: inv.roomId, staffAll: true },
            {
              id: latestPayment?.id ? `payment-${latestPayment.id}` : `payment-inv-${inv.id}-${paymentIso}`,
              type: 'PAYMENT_RECORDED',
              title: `Ghi nhận thanh toán ${roomLabel}${monthLabel}`,
              description: formattedAmount ? `Số tiền: ${formattedAmount} ₫` : `Trạng thái: ${statusLabel}`,
              detail: formattedAmount
                ? `Đã ghi nhận thanh toán ${formattedAmount} ₫ cho ${roomLabel}${monthLabel}. Trạng thái: ${statusLabel}.`
                : `Đã cập nhật hóa đơn ${roomLabel}${monthLabel}. Trạng thái: ${statusLabel}.`,
              createdAt: paymentIso,
              actorUserId: actingUserId,
              targetPathByRole: {
                ADMIN: '/dashboard',
                BQL: '/billing',
                RESIDENT: '/resident/invoices',
              },
            }
          );
        }
      } catch {
        // Non-blocking activity emission
      }
    }

    return res.status(idempotentOutcome.statusCode).json(idempotentOutcome.body);
  } catch (error: any) {
    if (error instanceof IdempotencyValidationError) {
      return res.status(error.statusCode).json({ success: false, data: null, message: error.message });
    }
    if (error?.code === 'P2002') {
      return res.status(409).json({
        success: false,
        data: null,
        message: 'Mã giao dịch (transactionCode) đã tồn tại trên hệ thống.',
      });
    }
    if (error.message?.startsWith('DUPLICATE_TRANSACTION_CODE:')) {
      return res.status(409).json({
        success: false,
        data: null,
        message: error.message.replace(/^[A-Z_]+:\s*/, ''),
      });
    }

    if (
      error.message?.startsWith('PARTIAL_PAYMENT_NOT_ALLOWED:') ||
      error.message?.startsWith('INVALID_TRANSITION:') ||
      error.message?.startsWith('ALREADY_PAID:') ||
      error.message?.startsWith('OVERPAYMENT:') ||
      error.message?.startsWith('STATUS_MISMATCH:')
    ) {
      return res.status(400).json({
        success: false,
        data: null,
        message: error.message.replace(/^[A-Z_]+:\s*/, ''),
      });
    }

    if (error.message?.startsWith('LOCK_FAILED:')) {
      return res.status(409).json({
        success: false,
        data: null,
        message: 'Hệ thống đang xử lý giao dịch thanh toán khác cho hóa đơn này. Vui lòng thử lại.',
      });
    }

    console.error('[Invoices Controller Error - PUT /:id/status]:', sanitizeForLog(String(error?.message || error)));
    res.status(500).json({
      success: false,
      data: null,
      message: 'Lỗi máy chủ khi cập nhật thanh toán.',
    });
  }
}
