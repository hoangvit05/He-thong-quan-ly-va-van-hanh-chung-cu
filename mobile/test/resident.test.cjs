const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { create, act } = require('react-test-renderer');
const axios = require('axios');

// Native rendering/storage are replaced only at the platform boundary.
// Screens, hooks, AuthProvider and Axios interceptors are the production modules.
const memory = new Map();
const secureMemory = new Map();
const storage = {
  getItem: async key => memory.get(key) ?? null,
  setItem: async (key, value) => { memory.set(key, value); },
  removeItem: async key => { memory.delete(key); },
};
const secureStoreMock = {
  isAvailableAsync: async () => true,
  getItemAsync: async key => secureMemory.get(key) ?? null,
  setItemAsync: async (key, value) => { secureMemory.set(key, value); },
  deleteItemAsync: async key => { secureMemory.delete(key); },
};

const appStateListeners = new Set();
const appState = { currentState: 'active', addEventListener: (event, handler) => {
  appStateListeners.add(handler); return { remove: () => appStateListeners.delete(handler) };
} };
async function setAppState(state) { await act(async () => { appState.currentState = state; for (const handler of appStateListeners) handler(state); }); }
let pickerResult = { canceled: true, assets: null };
let cameraGranted = true;
let pickerOptions;
const picker = {
  MediaTypeOptions: { All: 'All', Images: 'Images' },
  requestCameraPermissionsAsync: async () => ({ granted: cameraGranted }),
  launchCameraAsync: async options => { pickerOptions = options; return pickerResult; },
  launchImageLibraryAsync: async options => { pickerOptions = options; return pickerResult; },
};
let fileInfo = { exists: true, isDirectory: false, size: 1024 };
const sockets = [];
function createSocket(url, options) {
  const events = new Map();
  const socket = { url, options, events, connects: 0, disconnected: false,
    on(name, handler) { events.set(name, handler); return socket; },
    connect() { socket.connects++; return socket; },
    disconnect() { socket.disconnected = true; return socket; },
    removeAllListeners() { events.clear(); return socket; },
    fire(name, ...args) { events.get(name)?.(...args); },
  };
  sockets.push(socket); return socket;
}
const OriginalFormData = global.FormData;
class NativeFormData {
  constructor() { this.parts = []; }
  append(name, value) { this.parts.push([name, value]); }
  getParts() { return this.parts; }
  toString() { return '[object FormData]'; }
}

const native = { Platform: { OS: 'android', select: values => values.android ?? values.default },
  StyleSheet: { create: styles => styles } };
for (const name of ['View', 'Text', 'TextInput', 'Pressable', 'ScrollView', 'RefreshControl',
  'ActivityIndicator', 'KeyboardAvoidingView', 'Image', 'Modal']) native[name] = name;
native.AppState = appState;
const load = Module._load;
Module._load = function(name, ...args) {
  if (name === 'react-native') return native;
  if (name === '@expo/vector-icons/Ionicons') return 'Ionicons';
  if (name === 'expo-image-picker') return picker;
  if (name === 'expo-file-system') return {
    File: class MockFile { constructor(uri) { this.uri = uri; } info() { return fileInfo; } },
    getInfoAsync: async () => fileInfo,
  };
  if (name === 'expo-secure-store') return secureStoreMock;
  if (name === 'expo-status-bar') return { StatusBar: 'StatusBar' };
  if (name === 'socket.io-client') return { io: createSocket };
  if (name === '@react-native-async-storage/async-storage') return storage;
  if (name === 'react-native-safe-area-context') return { SafeAreaView: 'SafeAreaView', SafeAreaProvider: React.Fragment };
  if (name === '@react-navigation/native') return {
    useFocusEffect: callback => React.useEffect(callback, [callback]),
    NavigationContainer: ({ children }) => React.createElement('NavigationContainer', null, children),
  };
  // Keep AppNavigator and its first real screen; replace only the native tab renderer.
  if (name === '@react-navigation/bottom-tabs') return { createBottomTabNavigator: () => ({
    Navigator: ({ children }) => React.createElement(React.Children.toArray(children)[0].props.component),
    Screen: () => null,
  }) };
  return load.call(this, name, ...args);
};
for (const extension of ['.ts', '.tsx']) require.extensions[extension] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true, target: ts.ScriptTarget.ES2020 },
    fileName: filename,
  });
  module._compile(output.outputText, filename);
};
const { default: App } = require('../App.tsx');
const { apiClient, tokenStore, getAuthToken, setAuthToken, clearAuthToken } = require('../src/api/apiClient.ts');
const { createTokenStore } = require('../src/api/tokenStore.ts');
const { AuthProvider, useAuth } = require('../src/auth/AuthContext.tsx');
const { AuthScreen } = require('../src/screens/AuthScreen.tsx');
const { ProfileScreen } = require('../src/screens/ProfileScreen.tsx');
const { InvoiceScreen } = require('../src/screens/InvoiceScreen.tsx');
const { NotificationScreen } = require('../src/screens/NotificationScreen.tsx');
const { useResource } = require('../src/api/useResource.ts');
const { validatePassword, validMonth, safeQrUrl, money, errorMessage } = require('../src/api/resident.ts');
const resident = { id: 1, username: 'resident', fullName: 'Test Resident', role: 'RESIDENT', isApproved: true,
  email: null, phone: null, roomId: 2, room: { id: 2, roomNumber: 'A101', floor: 1, area: '72.5', status: 'OCCUPIED' } };
const invoice = { id: 7, month: '2026-11', managementFee: '100.00', parkingFee: '10.00', waterFee: '20.00',
  otherFee: '0.00', totalAmount: '130.00', paidAmount: '30.00', status: 'PARTIALLY_PAID', dueDate: null, payments: [] };
let renderer;
let calls;
let auth;
function ok(config, data, pagination, headers = {}) {
  return { config, status: 200, statusText: 'OK', headers, data: { success: true, data, pagination } };
}
function fail(config, status, message, headers = {}) {
  throw new axios.AxiosError(message, 'ERR_BAD_RESPONSE', config, undefined, {
    config, status, statusText: 'Error', headers, data: { success: false, data: null, message },
  });
}
function adapter(handler) {
  apiClient.defaults.adapter = async config => { calls.push(config); return handler(config); };
}
function Probe() { auth = useAuth(); return React.createElement('AuthState', { user: auth.user, restoring: auth.restoring }); }
async function mount(component, provider = false) {
  await act(async () => { renderer = create(provider
    ? React.createElement(AuthProvider, null, React.createElement(Probe), React.createElement(component))
    : React.createElement(component)); });
}
async function flush() { await act(async () => { await new Promise(resolve => setImmediate(resolve)); }); }
function text() { return renderer.root.findAllByType('Text').map(node => node.children.filter(child => typeof child === 'string' || typeof child === 'number').join('')).join(' '); }
async function input(label, value) {
  await act(async () => renderer.root.findAllByType('TextInput').find(node => node.props.accessibilityLabel === label).props.onChangeText(value));
}
async function press(title) {
  const button = renderer.root.findAllByType('Pressable').find(node =>
    node.findAllByType('Text').some(child => child.props.children === title));
  assert.ok(button, 'Missing button ' + title);
  assert.equal(button.props.disabled, false);
  await act(async () => { button.props.onPress(); });
}
beforeEach(async () => {
  calls = [];
  secureMemory.clear();
  memory.clear();
  await clearAuthToken();
  auth = null;
  adapter(config => ok(config, resident));
});
afterEach(async () => { if (renderer) { await act(async () => renderer.unmount()); renderer = null; } });

test('token interceptor attaches JWT and clears current session on 401', async () => {
  await setAuthToken(' valid-token ');
  adapter(config => {
    assert.equal(config.headers.get('Authorization'), 'Bearer valid-token');
    return fail(config, 401, 'Expired');
  });
  await assert.rejects(apiClient.get('/private'));
  assert.equal(await getAuthToken(), null);
});
test('late 401 cannot revoke a new login, even if JWT text is identical', async () => {
  await setAuthToken('same-token');
  let finish;
  adapter(config => new Promise((resolve, reject) => { finish = () => {
    try { fail(config, 401, 'Old response'); } catch (error) { reject(error); }
  }; }));
  const pending = apiClient.get('/slow');
  await new Promise(resolve => setImmediate(resolve));
  await setAuthToken('same-token');
  finish();
  await assert.rejects(pending);
  assert.equal(await getAuthToken(), 'same-token');
});
test('login 401 does not attach or erase an existing token', async () => {
  await setAuthToken('existing-token');
  adapter(config => { assert.equal(config.headers.get('Authorization'), undefined); return fail(config, 401, 'Wrong password'); });
  await assert.rejects(apiClient.post('/api/auth/login', {}));
  assert.equal(await getAuthToken(), 'existing-token');
});
test('serialized storage prevents a slow login write from surviving logout', async () => {
  let finish;
  let stored = null;
  const store = createTokenStore({ getItem: async () => stored, removeItem: async () => { stored = null; },
    setItem: async (key, value) => { await new Promise(resolve => { finish = resolve; }); stored = value; } });
  const login = store.set('token');
  await Promise.resolve();
  const logout = store.clear();
  finish();
  await Promise.all([login, logout]);
  assert.equal(stored, null);
  assert.equal((await store.snapshot()).token, null);
});
test('storage failure revokes memory, notifies subscribers and remains retryable', async () => {
  let broken = true, notified = 0;
  const store = createTokenStore({ getItem: async () => 'old', setItem: async () => {},
    removeItem: async () => { if (broken) throw new Error('Disk error'); } });
  await store.snapshot();
  store.subscribe(() => { notified++; });
  await assert.rejects(store.clear());
  assert.equal((await store.snapshot()).token, null);
  assert.equal(notified, 1);
  broken = false;
  await store.clear();
});
test('successful form login sends identifier, persists token and blocks duplicate submit', async () => {
  let finish;
  adapter(config => new Promise(resolve => { finish = () => resolve(ok(config, { token: 'login-token', user: resident })); }));
  await mount(AuthScreen, true);
  await input('Tên đăng nhập, email hoặc số điện thoại', ' resident ');
  await input('Mật khẩu', 'password');
  await press('Đăng nhập');
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].data), { identifier: 'resident', password: 'password' });
  assert.equal(renderer.root.findAllByType('Pressable').find(node => node.props.disabled).props.disabled, true);
  await act(async () => finish());
  assert.equal(auth.user.id, 1);
  assert.equal(await getAuthToken(), 'login-token');
});
test('empty login form makes no request; rejected login displays backend message', async () => {
  await mount(AuthScreen, true);
  await press('Đăng nhập');
  assert.equal(calls.length, 0);
  adapter(config => fail(config, 403, 'Account awaiting approval'));
  await input('Tên đăng nhập, email hoặc số điện thoại', 'resident');
  await input('Mật khẩu', 'password');
  await press('Đăng nhập');
  assert.match(text(), /Account awaiting approval/);
  assert.equal(auth.user, null);
});
test('non-resident login is rejected before persisting its JWT', async () => {
  adapter(config => ok(config, { token: 'admin-token', user: { ...resident, role: 'ADMIN' } }));
  await mount(AuthScreen, true);
  await input('Tên đăng nhập, email hoặc số điện thoại', 'admin');
  await input('Mật khẩu', 'password');
  await press('Đăng nhập');
  assert.equal(auth.user, null);
  assert.equal(await getAuthToken(), null);
});
test('restores valid session, and logout removes user and persisted token', async () => {
  await setAuthToken('saved');
  await mount(() => null, true);
  assert.equal(auth.user.id, 1);
  assert.equal(auth.restoring, false);
  await act(async () => auth.signOut());
  assert.equal(auth.user, null);
  assert.equal(await getAuthToken(), null);
});
test('offline restore preserves token and offers retry; 401 ends the session', async () => {
  await setAuthToken('saved');
  adapter(config => { throw new axios.AxiosError('Network Error', 'ERR_NETWORK', config); });
  await mount(() => null, true);
  assert.ok(auth.restoreError);
  assert.equal(await getAuthToken(), 'saved');
  adapter(config => fail(config, 401, 'Expired'));
  await act(async () => auth.restore());
  assert.equal(auth.user, null);
  assert.equal(auth.restoring, false);
  assert.equal(await getAuthToken(), null);
});
test('late profile response after logout cannot restore the previous user', async () => {
  await setAuthToken('saved');
  let finish;
  adapter(config => config.url === '/api/auth/logout' ? ok(config, null) : new Promise(resolve => { finish = () => resolve(ok(config, resident)); }));
  await mount(() => null, true);
  await act(async () => auth.signOut());
  await act(async () => finish());
  assert.equal(auth.user, null);
  assert.equal(await getAuthToken(), null);
});
test('profile renders real room fields and change-password revokes local session after POST', async () => {
  await setAuthToken('old-jwt');
  adapter(config => ok(config, config.url.endsWith('change-password') ? null : resident));
  await mount(ProfileScreen, true);
  assert.match(text(), /A101/);
  assert.match(text(), /72.5/);
  await press('Đổi mật khẩu');
  await input('Mật khẩu hiện tại', 'oldpass');
  await input('Mật khẩu mới (6–100 ký tự)', 'newpass');
  await input('Nhập lại mật khẩu mới', 'wrong');
  await press('Lưu mật khẩu mới');
  assert.equal(calls.filter(c => c.method === 'post').length, 0);
  await input('Nhập lại mật khẩu mới', 'newpass');
  await press('Lưu mật khẩu mới');
  const request = calls.find(c => c.method === 'post');
  assert.deepEqual(JSON.parse(request.data), { currentPassword: 'oldpass', newPassword: 'newpass', confirmPassword: 'newpass' });
  assert.equal(renderer.root.findAllByType('TextInput').length, 0);
  assert.equal(auth.user, null);
  assert.equal(await getAuthToken(), null);
  assert.match(auth.sessionNotice, /đăng nhập lại/i);
});
test('profile without a linked room renders an explanation instead of crashing', async () => {
  adapter(config => ok(config, { ...resident, roomId: null, room: null }));
  await mount(ProfileScreen, true);
  assert.match(text(), /chưa được gắn căn hộ/);
});
test('invoice flow uses server QR and remaining balance, never a payment write', async () => {
  adapter(config => ok(config, config.url.includes('/vietqr')
    ? { invoiceId: 7, remainingAmount: '100.00', paidAmount: '30.00', isFullyPaid: false, vietQrUrl: 'https://img.vietqr.io/test.png' }
    : [invoice]));
  await mount(InvoiceScreen);
  await press('Xem chi tiết và thanh toán');
  const image = renderer.root.findByType('Image');
  assert.equal(image.props.source.uri, 'https://img.vietqr.io/test.png');
  assert.match(text(), /Ban quản lý đối soát/);
  await act(async () => image.props.onError());
  assert.equal(renderer.root.findAllByType('Image').length, 0);
  await press('Thử lại');
  assert.equal(renderer.root.findAllByType('Image').length, 1);
  await press('Kiểm tra lại thanh toán');
  assert.ok(calls.every(c => c.method === 'get'));
});
test('fully paid invoice has no QR image; invalid month never triggers a filtered request', async () => {
  adapter(config => ok(config, config.url.includes('/vietqr')
    ? { invoiceId: 7, remainingAmount: '0', paidAmount: '130', isFullyPaid: true, vietQrUrl: null } : [invoice]));
  await mount(InvoiceScreen);
  await input('Tháng (YYYY-MM, để trống để xem tất cả)', '2026-13');
  await press('Tra cứu');
  assert.equal(calls.length, 1);
  await input('Tháng (YYYY-MM, để trống để xem tất cả)', '2026-11');
  await press('Tra cứu');
  assert.ok(calls.some(c => c.url.includes('month=2026-11') && c.url.includes('page=1')));
  await press('Xem chi tiết và thanh toán');
  assert.equal(renderer.root.findAllByType('Image').length, 0);
  assert.match(text(), /Đã thanh toán đầy đủ/);
});
test('notification pagination and detail use backend pages without supplying a room override', async () => {
  adapter(config => ok(config, [{ id: 1, title: 'Building notice', content: 'Full content', targetRoom: null, createdAt: '2026-11-18T00:00:00Z' }],
    { page: config.url.includes('page=2') ? 2 : 1, totalPages: 2, total: 21, limit: 20 }));
  await mount(NotificationScreen);
  await press('Đọc thông báo');
  assert.match(text(), /Full content/);
  await press('Đóng thông báo');
  await press('Trang sau');
  assert.ok(calls.some(c => c.url.includes('page=2')));
  assert.ok(calls.every(c => !c.url.includes('targetRoom')));
  await press('Trang trước');
  assert.match(calls.at(-1).url, /page=1/);
});
test('resource empty state, request error and retry are visible in notifications', async () => {
  adapter(config => fail(config, 500, 'Temporary failure'));
  await mount(NotificationScreen);
  assert.match(text(), /Temporary failure/);
  adapter(config => ok(config, [], { page: 1, totalPages: 0, total: 0, limit: 20 }));
  await press('Thử lại');
  assert.match(text(), /Chưa có thông báo/);
});
test('changing resource URL cancels an older response', async () => {
  let result, finishOld;
  function Resource({ url }) { result = useResource(url); return null; }
  adapter(config => config.url === '/old'
    ? new Promise(resolve => { finishOld = () => resolve(ok(config, 'old')); })
    : ok(config, 'new'));
  await act(async () => { renderer = create(React.createElement(Resource, { url: '/old' })); });
  await act(async () => renderer.update(React.createElement(Resource, { url: '/new' })));
  assert.equal(result.data, 'new');
  await act(async () => finishOld());
  await flush();
  assert.equal(result.data, 'new');
});
test('input policies match backend password bounds and reject unsafe QR schemes', () => {
  assert.ok(validatePassword('old', '12345', '12345'));
  assert.ok(validatePassword('samepass', 'samepass', 'samepass'));
  assert.equal(validatePassword('oldpass', 'newpass', 'newpass'), null);
  assert.equal(validMonth('2026-00'), false);
  assert.equal(validMonth('2026-12'), true);
  assert.equal(safeQrUrl('data:image/png;base64,xxx'), null);
  assert.equal(safeQrUrl('javascript:alert(1)'), null);
});


// Exercise the real entry point and navigation composition, not a manually wrapped screen.
test('app entry shows login without a saved session and does not fetch private data', async () => {
  await mount(App);
  assert.match(text(), /Chào mừng về nhà/);
  assert.equal(calls.length, 0);
  assert.equal(renderer.root.findAllByType('NavigationContainer').length, 0);
});

test('app entry holds the loading gate until session restoration finishes', async () => {
  await setAuthToken('saved');
  let finish;
  adapter(config => config.url === '/api/auth/logout' ? ok(config, null) : new Promise(resolve => { finish = () => resolve(ok(config, resident)); }));
  await mount(App);
  assert.equal(renderer.root.findAllByType('ActivityIndicator').length, 1);
  assert.equal(renderer.root.findAllByType('TextInput').length, 0);
  assert.equal(renderer.root.findAllByType('NavigationContainer').length, 0);
  adapter(config => ok(config, resident));
  await act(async () => finish());
  assert.match(text(), /Căn hộ của tôi/);
  assert.match(text(), /A101/);
});

test('app entry completes login and logout through the actual session gate', async () => {
  adapter(config => ok(config, config.url.endsWith('/login')
    ? { token: 'login-token', user: resident } : resident));
  await mount(App);
  await input('Tên đăng nhập, email hoặc số điện thoại', 'resident');
  await input('Mật khẩu', 'password');
  await press('Đăng nhập');
  assert.match(text(), /Căn hộ của tôi/);
  assert.equal(renderer.root.findAllByType('NavigationContainer').length, 1);
  await press('Đăng xuất');
  assert.match(text(), /Chào mừng về nhà/);
  assert.equal(renderer.root.findAllByType('NavigationContainer').length, 0);
  assert.equal(await getAuthToken(), null);
});

test('app entry returns an expired saved session to login without a retry loop', async () => {
  await setAuthToken('expired');
  adapter(config => fail(config, 401, 'Expired'));
  await mount(App);
  assert.match(text(), /Chào mừng về nhà/);
  assert.doesNotMatch(text(), /Kết nối lại phiên đăng nhập/);
  assert.equal(await getAuthToken(), null);
});

test('app entry retries an offline restore and opens the resident profile', async () => {
  await setAuthToken('saved');
  adapter(config => { throw new axios.AxiosError('Network Error', 'ERR_NETWORK', config); });
  await mount(App);
  assert.match(text(), /Kết nối lại phiên đăng nhập/);
  assert.equal(await getAuthToken(), 'saved');
  adapter(config => ok(config, resident));
  await press('Thử lại');
  assert.match(text(), /Căn hộ của tôi/);
  assert.doesNotMatch(text(), /Kết nối lại phiên đăng nhập/);
});

test('app entry allows abandoning an offline session and signing in again', async () => {
  await setAuthToken('saved');
  adapter(config => { throw new axios.AxiosError('Network Error', 'ERR_NETWORK', config); });
  await mount(App);
  await press('Xóa phiên và đăng nhập lại');
  assert.match(text(), /Chào mừng về nhà/);
  assert.equal(await getAuthToken(), null);
});

test('app entry removes private screens when an active session receives 401', async () => {
  await setAuthToken('saved');
  await mount(App);
  assert.match(text(), /Căn hộ của tôi/);
  adapter(config => fail(config, 401, 'Expired'));
  await act(async () => { await assert.rejects(apiClient.get('/private')); });
  assert.match(text(), /Chào mừng về nhà/);
  assert.equal(renderer.root.findAllByType('NavigationContainer').length, 0);
});

test('unapproved resident cannot save a login token', async () => {
  adapter(config => ok(config, { token: 'pending-token', user: { ...resident, isApproved: false } }));
  await mount(AuthScreen, true);
  await input('Tên đăng nhập, email hoặc số điện thoại', 'pending');
  await input('Mật khẩu', 'password');
  await press('Đăng nhập');
  assert.match(text(), /chờ Ban quản lý phê duyệt/);
  assert.equal(auth.user, null);
  assert.equal(await getAuthToken(), null);
});

test('late ineligible restore cannot revoke a newer valid login', async () => {
  await setAuthToken('old-session');
  let finishOld;
  adapter(config => new Promise(resolve => {
    finishOld = () => resolve(ok(config, { ...resident, isApproved: false }));
  }));
  await mount(() => null, true);
  adapter(config => ok(config, { token: 'new-session', user: resident }));
  await act(async () => auth.signIn('resident', 'password'));
  await act(async () => finishOld());
  assert.equal(auth.user.id, resident.id);
  assert.equal(await getAuthToken(), 'new-session');
  assert.equal(auth.restoreError, '');
  assert.equal(auth.restoring, false);
});

const { CreateTicketScreen } = require('../src/screens/CreateTicketScreen.tsx');
const { TicketTimelineScreen } = require('../src/screens/TicketTimelineScreen.tsx');
const { RatingScreen } = require('../src/screens/RatingScreen.tsx');
const { FeedbackScreen } = require('../src/screens/FeedbackScreen.tsx');
const { validateTicket, validateFeedback } = require('../src/api/maintenance.ts');
const ticketFixture = { id: 42, title: 'Rò nước', category: 'Nước', description: 'Ống nước dưới bồn bị rò',
  residentId: 1, roomId: 2, room: { roomNumber: 'A101' }, status: 'PENDING', isDuplicate: false,
  createdAt: '2026-11-20T01:00:00Z', updatedAt: '2026-11-20T02:00:00Z', rating: null, ratingComment: null };
const feedbackFixture = { id: 9, title: 'Vệ sinh hành lang', content: 'Đề nghị vệ sinh hành lang tầng một',
  reply: 'Đã lên lịch vệ sinh.', isResolved: true, createdAt: '2026-11-20T01:00:00Z', repliedAt: '2026-11-20T02:00:00Z' };
const pagination = (page = 1, totalPages = 1) => ({ page, totalPages, limit: 10, total: totalPages * 10 });
async function fillTicket() {
  await input('Danh mục sự cố', ' Nước ');
  await input('Mô tả sự cố', ' Ống nước dưới bồn bị rò ');
}
function visibleButton(title) {
  return renderer.root.findAllByType('Pressable').find(node => node.findAllByType('Text').some(child => child.props.children === title));
}

test('ticket form validates before POST and sends only resident input; duplicate remains accepted', async () => {
  adapter(config => ok(config, { ...ticketFixture, isDuplicate: true }));
  await mount(CreateTicketScreen);
  await press('Gửi báo hỏng');
  assert.equal(calls.length, 0);
  assert.match(text(), /Danh mục cần/);
  await fillTicket();
  await press('Gửi báo hỏng');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/tickets');
  assert.deepEqual(JSON.parse(calls[0].data), { category: 'Nước', description: 'Ống nước dưới bồn bị rò' });
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
  assert.match(text(), /Phiếu vẫn được tiếp nhận/);
  assert.equal(visibleButton('Gửi báo hỏng'), undefined);
  await press('Tạo phiếu khác');
  assert.equal(renderer.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === 'Danh mục sự cố').props.value, '');
});

test('ticket common area explicitly sends null and immediate double tap makes one POST', async () => {
  let finish;
  adapter(config => new Promise(resolve => { finish = () => resolve(ok(config, ticketFixture)); }));
  await mount(CreateTicketScreen); await fillTicket(); await press('Chuyển sang khu vực chung');
  const handler = visibleButton('Gửi báo hỏng').props.onPress;
  await act(async () => { handler(); handler(); });
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(calls[0].data).roomId, null);
  assert.equal(visibleButton('Đang gửi...').props.disabled, true);
  await act(async () => finish());
});

test('ticket POST conflict keeps input and displays backend reason without auto-retry', async () => {
  adapter(config => fail(config, 409, 'Vui lòng đợi trước khi gửi phiếu tiếp theo.'));
  await mount(CreateTicketScreen); await fillTicket(); await press('Gửi báo hỏng');
  assert.equal(calls.length, 1);
  assert.match(text(), /Vui lòng đợi/);
  assert.equal(renderer.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === 'Danh mục sự cố').props.value, ' Nước ');
  assert.equal(visibleButton('Gửi báo hỏng').props.disabled, false);
});

test('leaving ticket form cancels the request and ignores its late success', async () => {
  let finish;
  adapter(config => new Promise(resolve => { finish = () => resolve(ok(config, ticketFixture)); }));
  await mount(CreateTicketScreen); await fillTicket(); await press('Gửi báo hỏng');
  const signal = calls[0].signal;
  await act(async () => renderer.unmount()); renderer = null;
  assert.equal(signal.aborted, true);
  await act(async () => finish());
});

test('ticket list paginates only own endpoint and detail reload shows current status', async () => {
  let detailStatus = 'ASSIGNED';
  adapter(config => config.url === '/api/tickets/42'
    ? ok(config, { ...ticketFixture, status: detailStatus, technician: { fullName: 'Thợ A', phone: '0900000000' } })
    : ok(config, [ticketFixture], pagination(config.url.includes('page=2') ? 2 : 1, 2)));
  await mount(TicketTimelineScreen); await press('Trang sau');
  assert.equal(calls.at(-1).url, '/api/tickets/my-tickets?page=2&limit=10');
  await press('Xem phiếu #42');
  assert.equal(calls.at(-1).url, '/api/tickets/42');
  assert.match(text(), /Đã gán thợ — Hiện tại/); assert.match(text(), /Thợ A/);
  detailStatus = 'COMPLETED';
  await press('Cập nhật tiến độ');
  assert.match(text(), /Đã sửa xong — Hiện tại/);
  assert.doesNotMatch(text(), /Đã gán thợ — Hiện tại/);
  assert.ok(calls.every(c => !c.url.includes('residentId') && !c.url.includes('roomId')));
});

test('closed ticket without rating is not presented as accepted repair', async () => {
  adapter(config => ok(config, config.url === '/api/tickets/42'
    ? { ...ticketFixture, status: 'CLOSED' } : [ticketFixture], pagination()));
  await mount(TicketTimelineScreen); await press('Xem phiếu #42');
  assert.match(text(), /Đóng phiếu — Hiện tại/);
  assert.doesNotMatch(text(), /Đã sửa xong — Hiện tại/);
  assert.match(text(), /Phiếu đóng có thể là phiếu đã hủy/);
  assert.doesNotMatch(text(), /null\/5/);
});

test('ticket list and detail errors are retryable and do not show private stale data', async () => {
  adapter(config => fail(config, 500, 'Tạm thời không tải được phiếu.'));
  await mount(TicketTimelineScreen);
  assert.match(text(), /Tạm thời không tải được phiếu/);
  adapter(config => ok(config, [ticketFixture], pagination()));
  await press('Thử lại');
  adapter(config => fail(config, 403, 'Bạn không có quyền xem phiếu này.'));
  await press('Xem phiếu #42');
  assert.match(text(), /Bạn không có quyền xem phiếu này/);
  assert.doesNotMatch(text(), /Ống nước dưới bồn bị rò/);
});

test('rating requires stars and explicit acceptance, sends ratingComment and refreshes pending list', async () => {
  let rated = false;
  adapter(config => {
    if (config.method === 'post') { rated = true; return ok(config, { ...ticketFixture, status: 'CLOSED', rating: 4 }); }
    return ok(config, config.url === '/api/tickets/42'
      ? { ...ticketFixture, status: 'COMPLETED' }
      : rated ? [] : [{ ...ticketFixture, status: 'COMPLETED' }], pagination());
  });
  await mount(RatingScreen);
  assert.equal(calls[0].url, '/api/tickets/my-tickets?page=1&limit=10&status=COMPLETED');
  await press('Nghiệm thu phiếu #42');
  await press('Gửi đánh giá và đóng phiếu');
  assert.match(text(), /Chọn điểm đánh giá/);
  await press('4 sao'); await press('Gửi đánh giá và đóng phiếu');
  assert.match(text(), /Vui lòng xác nhận/);
  assert.equal(calls.filter(c => c.method === 'post').length, 0);
  await input('Nhận xét nghiệm thu (không bắt buộc)', ' Sửa tốt ');
  await press('Xác nhận đã kiểm tra sửa chữa');
  await press('Gửi đánh giá và đóng phiếu');
  const post = calls.find(c => c.method === 'post');
  assert.equal(post.url, '/api/tickets/42/rate');
  assert.deepEqual(JSON.parse(post.data), { rating: 4, ratingComment: 'Sửa tốt' });
  assert.match(text(), /Đã ghi nhận đánh giá/);
  assert.match(text(), /Không có phiếu đang chờ nghiệm thu/);
});

test('rating rechecks detail and refuses a ticket that was already closed', async () => {
  adapter(config => ok(config, config.url === '/api/tickets/42'
    ? { ...ticketFixture, status: 'CLOSED' } : [{ ...ticketFixture, status: 'COMPLETED' }], pagination()));
  await mount(RatingScreen); await press('Nghiệm thu phiếu #42');
  assert.match(text(), /Phiếu không còn ở trạng thái chờ nghiệm thu/);
  assert.equal(visibleButton('Gửi đánh giá và đóng phiếu'), undefined);
  assert.equal(calls.filter(c => c.method === 'post').length, 0);
});

test('rating double tap sends once and backend rejection keeps the form', async () => {
  let rejectPost;
  adapter(config => {
    if (config.method === 'post') return new Promise((resolve, reject) => { rejectPost = () => {
      try { fail(config, 400, 'Phiếu đã đóng trước đó.'); } catch (error) { reject(error); }
    }; });
    return ok(config, config.url === '/api/tickets/42' ? { ...ticketFixture, status: 'COMPLETED' }
      : [{ ...ticketFixture, status: 'COMPLETED' }], pagination());
  });
  await mount(RatingScreen); await press('Nghiệm thu phiếu #42'); await press('5 sao'); await press('Xác nhận đã kiểm tra sửa chữa');
  const handler = visibleButton('Gửi đánh giá và đóng phiếu').props.onPress;
  await act(async () => { handler(); handler(); });
  assert.equal(calls.filter(c => c.method === 'post').length, 1);
  await act(async () => rejectPost());
  assert.match(text(), /Phiếu đã đóng trước đó/);
  assert.equal(visibleButton('Gửi đánh giá và đóng phiếu').props.disabled, false);
});

test('feedback shows BQL reply, validates form and posts only title/content then resets to first page', async () => {
  adapter(config => ok(config, config.method === 'post' ? feedbackFixture : [feedbackFixture],
    pagination(config.url.includes('page=2') ? 2 : 1, 2)));
  await mount(FeedbackScreen);
  assert.match(text(), /Đã lên lịch vệ sinh/); assert.match(text(), /Đã giải quyết/);
  await press('Gửi góp ý');
  assert.equal(calls.filter(c => c.method === 'post').length, 0);
  await press('Trang sau');
  await input('Tiêu đề góp ý', ' Vệ sinh hành lang ');
  await input('Nội dung góp ý', ' Đề nghị vệ sinh hành lang tầng một ');
  await press('Gửi góp ý');
  const post = calls.find(c => c.method === 'post');
  assert.equal(post.url, '/api/feedback');
  assert.deepEqual(JSON.parse(post.data), { title: 'Vệ sinh hành lang', content: 'Đề nghị vệ sinh hành lang tầng một' });
  assert.equal(calls.at(-1).url, '/api/feedback/my-feedback?page=1&limit=10');
  assert.match(text(), /Đã tiếp nhận góp ý #9/);
  assert.equal(renderer.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === 'Tiêu đề góp ý').props.value, '');
});

test('feedback failure preserves content, prevents double submission and leaves retry available', async () => {
  let finish;
  adapter(config => config.method === 'post' ? new Promise((resolve, reject) => { finish = () => {
    try { fail(config, 500, 'Chưa gửi được góp ý.'); } catch (error) { reject(error); }
  }; }) : ok(config, [], pagination()));
  await mount(FeedbackScreen);
  assert.match(text(), /Bạn chưa gửi góp ý nào/);
  await input('Tiêu đề góp ý', 'Vệ sinh'); await input('Nội dung góp ý', 'Cần vệ sinh hành lang');
  const handler = visibleButton('Gửi góp ý').props.onPress;
  await act(async () => { handler(); handler(); });
  assert.equal(calls.filter(c => c.method === 'post').length, 1);
  await act(async () => finish());
  assert.match(text(), /Chưa gửi được góp ý/);
  assert.equal(renderer.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === 'Nội dung góp ý').props.value, 'Cần vệ sinh hành lang');
  assert.equal(visibleButton('Gửi góp ý').props.disabled, false);
});

test('feedback list error can retry without resending a feedback', async () => {
  adapter(config => fail(config, 500, 'Lỗi danh sách góp ý.'));
  await mount(FeedbackScreen); assert.match(text(), /Lỗi danh sách góp ý/);
  adapter(config => ok(config, [{ ...feedbackFixture, reply: null, repliedAt: null, isResolved: false }], pagination()));
  await press('Thử lại');
  assert.match(text(), /Chưa có phản hồi/); assert.match(text(), /Đang xử lý/);
  assert.ok(calls.every(config => config.method === 'get'));
});

test('maintenance input limits match backend contracts, including no Base64 feedback', () => {
  assert.equal(validateTicket('a'.repeat(100), 'a'.repeat(50), 'a'.repeat(2000)), '');
  assert.ok(validateTicket('a'.repeat(101), 'Nước', 'Rò nước'));
  assert.ok(validateTicket('', ' ', 'Rò nước'));
  assert.ok(validateTicket('', 'Nước', ' 1234 '));
  assert.ok(validateTicket('', 'a'.repeat(51), 'Rò nước'));
  assert.ok(validateTicket('', 'Nước', 'a'.repeat(2001)));
  assert.equal(validateFeedback('abc', '12345'), '');
  assert.equal(validateFeedback('a'.repeat(200), 'a'.repeat(2000)), '');
  assert.ok(validateFeedback('ab', '12345'));
  assert.ok(validateFeedback('a'.repeat(201), '12345'));
  assert.ok(validateFeedback('abc', '1234'));
  assert.ok(validateFeedback('abc', 'a'.repeat(2001)));
  assert.ok(validateFeedback('abc', 'data:image/png;base64,aaaa'));
});

const {
  validateAttachment, pickAttachment, uploadAttachment, uploadClient, mediaLimits,
  MediaTransferError, loadPendingMedia, clearPendingMedia,
} = require('../src/api/media.ts');
const {
  useNotificationUpdates, MAX_SERVER_DISCONNECT_RETRIES, SOCKET_STABILITY_WINDOW_MS,
} = require('../src/api/useNotificationUpdates.ts');
const photo = { uri: 'file:///photo.jpg', name: 'attachment.jpg', kind: 'image', format: 'jpg', mimeType: 'image/jpeg', bytes: 1024 };
const signature = { cloudName: 'demo-cloud', apiKey: 'public-key', timestamp: 12345, signature: 'test-signature',
  folder: 'apartment/tickets', publicId: 'tickets_u1_test', resourceType: 'image', deliveryType: 'authenticated',
  uploadUrl: 'https://api.cloudinary.com/v1_1/demo-cloud/image/upload', allowedFormats: ['jpg', 'jpeg', 'png', 'webp'],
  maxFileSize: mediaLimits.image, tags: 'apartment,tickets,u_1', context: 'uploaded_by=1|purpose=tickets', intentToken: 'test-intent' };
const confirmedPhoto = { publicId: 'apartment/tickets/tickets_u1_test',
  secureUrl: 'https://res.cloudinary.com/demo-cloud/image/authenticated/v1/apartment/tickets/tickets_u1_test.jpg',
  resourceType: 'image', format: 'jpg', bytes: 1024, purpose: 'tickets' };
let cloudCalls = [];
function mediaAdapters(overrides = {}) {
  adapter(config => {
    if (config.url === '/api/media/signature') return ok(config, { ...signature, ...overrides.signature });
    if (config.url === '/api/media/confirm') return ok(config, { ...confirmedPhoto, ...overrides.confirmed });
    if (config.url === '/api/tickets') return ok(config, ticketFixture);
    throw Error('Unexpected request '+config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, statusText: 'OK', headers: {}, data: {
      public_id: confirmedPhoto.publicId, resource_type: 'image', ...overrides.uploaded,
    } };
  };
}
beforeEach(() => {
  appState.currentState = 'active'; sockets.length = 0; pickerResult = { canceled: true, assets: null };
  cameraGranted = true; pickerOptions = null; fileInfo = { exists: true, isDirectory: false, size: 1024 };
  cloudCalls = []; global.FormData = NativeFormData;
});
afterEach(() => { global.FormData = OriginalFormData; });

test('attachment policy accepts exact limits and rejects oversize, unsupported and unsafe files', () => {
  validateAttachment({ ...photo, bytes: mediaLimits.image });
  validateAttachment({ ...photo, kind: 'video', format: 'mp4', mimeType: 'video/mp4', bytes: mediaLimits.video });
  for (const invalid of [{ bytes: 0 }, { bytes: NaN }, { bytes: mediaLimits.image + 1 }, { uri: 'data:image/jpeg;base64,aaaa' },
    { uri: 'https://example.com/photo.jpg' }, { format: 'heic', mimeType: 'image/heic' }, { mimeType: 'video/mp4' }]) {
    assert.throws(() => validateAttachment({ ...photo, ...invalid }));
  }
  assert.throws(() => validateAttachment({ ...photo, kind: 'video', format: 'mov', mimeType: 'video/quicktime', bytes: mediaLimits.video + 1 }));
});

test('picker handles cancellation, camera denial and filesystem size fallback without Base64', async () => {
  assert.equal(await pickAttachment(), null);
  cameraGranted = false;
  await assert.rejects(pickAttachment(true), /quyền camera/);
  cameraGranted = true;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileName: null }] };
  const picked = await pickAttachment(true);
  assert.equal(picked.bytes, 1024); assert.equal(picked.format, 'jpg');
  assert.equal(pickerOptions.base64, false); assert.equal(pickerOptions.exif, false);
  assert.deepEqual(pickerOptions.mediaTypes, ['images']);
  fileInfo = { exists: false };
  await assert.rejects(pickAttachment(), /dung lượng/);
});

test('picker accepts MP4 and rejects oversized video before any network request', async () => {
  pickerResult = { canceled: false, assets: [{ uri: 'file:///clip.mp4', type: 'video', mimeType: 'video/mp4', fileSize: 100 }] };
  assert.equal((await pickAttachment()).kind, 'video');
  pickerResult.assets[0].fileSize = mediaLimits.video + 1;
  await assert.rejects(pickAttachment(), /20 MB/);
  assert.equal(calls.length, 0);
});

test('signed upload sends multipart without resident JWT, then confirms before returning URL', async () => {
  await setAuthToken('resident-secret'); mediaAdapters();
  const result = await uploadAttachment(photo, new AbortController().signal);
  assert.equal(result.secureUrl, confirmedPhoto.secureUrl);
  assert.deepEqual(calls.map(c => c.url), ['/api/media/signature', '/api/media/confirm']);
  assert.deepEqual(JSON.parse(calls[0].data), { purpose: 'tickets', resourceType: 'image' });
  assert.equal(calls[0].headers.get('Authorization'), 'Bearer resident-secret');
  assert.equal(cloudCalls[0].headers.get('Authorization'), undefined);
  const parts = new Map(cloudCalls[0].data.getParts());
  assert.deepEqual(parts.get('file'), { uri: photo.uri, name: photo.name, type: photo.mimeType });
  assert.equal(parts.get('type'), 'authenticated'); assert.equal(parts.get('overwrite'), 'false');
  assert.equal(parts.has('intentToken'), false);
  assert.deepEqual(JSON.parse(calls[1].data), { publicId: confirmedPhoto.publicId, resourceType: 'image', intentToken: signature.intentToken });
});

test('upload rejects untrusted destinations, public delivery and server limits before sending file', async () => {
  await setAuthToken('resident');
  for (const invalid of [{ uploadUrl: 'https://evil.example/upload' }, { deliveryType: 'upload' },
    { maxFileSize: 10 }, { allowedFormats: ['png'] }, { resourceType: 'video' }]) {
    mediaAdapters({ signature: invalid });
    await assert.rejects(uploadAttachment(photo, new AbortController().signal));
  }
  assert.equal(cloudCalls.length, 0);
});

test('upload refuses mismatched asset IDs and unconfirmed URLs', async () => {
  await setAuthToken('resident'); mediaAdapters({ uploaded: { public_id: 'someone-else' } });
  await assert.rejects(uploadAttachment(photo, new AbortController().signal), /không khớp/);
  assert.equal(calls.some(c => c.url === '/api/media/confirm'), false);
  calls = [];
  mediaAdapters({ confirmed: { secureUrl: 'https://evil.example/file.jpg' } });
  await assert.rejects(uploadAttachment(photo, new AbortController().signal), /chưa xác nhận/);
  assert.equal(calls.some(c => c.url === '/api/tickets'), false);
});

test('changing session during file transfer prevents confirmation and ticket creation', async () => {
  await setAuthToken('old'); mediaAdapters();
  let finish;
  uploadClient.defaults.adapter = config => new Promise(resolve => {
    finish = () => resolve({ config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } });
  });
  const pending = uploadAttachment(photo, new AbortController().signal);
  await flush();
  await setAuthToken('new'); finish();
  await assert.rejects(pending, /Phiên đăng nhập đã thay đổi/);
  assert.equal(calls.some(c => c.url === '/api/media/confirm'), false);
});

test('ticket with selected attachment uses only confirmed URL and blocks double tap across upload', async () => {
  await setAuthToken('resident'); mediaAdapters();
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  let finish;
  uploadClient.defaults.adapter = config => new Promise(resolve => { cloudCalls.push(config); finish = () =>
    resolve({ config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } }); });
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  assert.equal(renderer.root.findAllByType('Image').length, 1);
  const send = visibleButton('Gửi báo hỏng').props.onPress;
  await act(async () => { send(); send(); }); await flush();
  assert.equal(cloudCalls.length, 1);
  assert.equal(calls.some(c => c.url === '/api/tickets'), false);
  await act(async () => finish());
  const post = calls.find(c => c.url === '/api/tickets');
  assert.equal(JSON.parse(post.data).mediaUrl, confirmedPhoto.secureUrl);
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
});

test('upload failure keeps selected file and prevents ticket POST; removing file allows plain ticket', async () => {
  await setAuthToken('resident'); mediaAdapters();
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  uploadClient.defaults.adapter = async config => fail(config, 503, 'Dịch vụ tệp tạm ngưng.');
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video'); await press('Gửi báo hỏng');
  assert.match(text(), /Dịch vụ tệp tạm ngưng/);
  assert.equal(calls.some(c => c.url === '/api/tickets'), false);
  assert.equal(renderer.root.findAllByType('Image').length, 1);
  await press('Bỏ tệp đính kèm'); await press('Gửi báo hỏng');
  assert.equal(JSON.parse(calls.find(c => c.url === '/api/tickets').data).mediaUrl, undefined);
});

test('resource polling refreshes visible data and pauses in background and on unmount', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let state = 'PENDING';
  function PollProbe() { const r = useResource('/poll', 15000); return React.createElement('Text', null, r.data?.status || 'loading'); }
  adapter(config => ok(config, { status: state }));
  await mount(PollProbe); assert.match(text(), /PENDING/);
  state = 'COMPLETED'; await act(async () => t.mock.timers.tick(15000)); assert.match(text(), /COMPLETED/);
  await setAppState('background'); const pausedCount = calls.length;
  await act(async () => t.mock.timers.tick(45000)); assert.equal(calls.length, pausedCount);
  await setAppState('active'); assert.equal(calls.length, pausedCount + 1);
  await act(async () => renderer.unmount()); renderer = null;
  const unmountedCount = calls.length;
  await act(async () => t.mock.timers.tick(45000)); assert.equal(calls.length, unmountedCount);
});

test('poll does not cancel a slow in-flight request or overlap requests', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let finish;
  adapter(config => new Promise(resolve => { finish = () => resolve(ok(config, { status: 'ASSIGNED' })); }));
  function PollProbe() { const r = useResource('/slow-poll', 15000); return React.createElement('Text', null, r.data?.status || 'loading'); }
  await mount(PollProbe);
  await act(async () => t.mock.timers.tick(45000));
  assert.equal(calls.length, 1); assert.equal(calls[0].signal.aborted, false);
  await act(async () => finish()); assert.match(text(), /ASSIGNED/);
});

test('foreground socket authenticates with JWT, refreshes on events/reconnect and disconnects on logout', async () => {
  await setAuthToken('resident-secret');
  let refreshed = 0;
  function UpdatesProbe() { useNotificationUpdates(() => { refreshed++; }); return null; }
  await mount(UpdatesProbe);
  const socket = sockets[0]; assert.ok(socket);
  assert.deepEqual(socket.options.auth, { token: 'resident-secret' });
  assert.equal(socket.events.has('notification:new'), true);
  await act(async () => { socket.fire('connect'); socket.fire('notification:new', { roomId: 999 }); });
  assert.equal(refreshed, 2);
  assert.equal(socket.events.has('join'), false);
  await setAppState('background'); assert.equal(socket.disconnected, true); assert.equal(socket.events.size, 0);
  await setAppState('active'); assert.equal(sockets.length, 2);
  await act(async () => { sockets[1].fire('disconnect', 'io server disconnect'); });
  assert.equal(sockets[1].connects, 2);
  await act(async () => clearAuthToken());
  assert.equal(sockets[1].disconnected, true);
  assert.equal(sockets[1].events.size, 0);
});

test('notification event reloads authorized API page one instead of rendering untrusted event payload', async () => {
  await setAuthToken('resident');
  adapter(config => ok(config, [{ id: 1, title: 'Thông báo thật', content: 'Từ API', createdAt: '2026-11-20', targetRoom: null }], pagination(1, 2)));
  await mount(NotificationScreen); await press('Trang sau');
  assert.match(calls.at(-1).url, /page=2/);
  await act(async () => sockets[0].fire('notification:new', { title: 'Tin không được phép', content: 'payload' }));
  assert.equal(calls.at(-1).url, '/api/notifications?page=1&limit=20');
  assert.doesNotMatch(text(), /Tin không được phép/);
  assert.match(text(), /Thông báo thật/);
});

test('ticket progress renders all five server states and refreshes without inventing completion', async () => {
  let status = 'PENDING';
  adapter(config => ok(config, config.url === '/api/tickets/42'
    ? { ...ticketFixture, status } : [ticketFixture], pagination()));
  await mount(TicketTimelineScreen); await press('Xem phiếu #42');
  for (const [value, label] of [['PENDING', 'Mới gửi'], ['ASSIGNED', 'Đã gán thợ'], ['IN_PROGRESS', 'Đang sửa'], ['COMPLETED', 'Đã sửa xong'], ['CLOSED', 'Đóng phiếu']]) {
    status = value; await press('Cập nhật tiến độ');
    assert.ok(text().includes(label + ' — Hiện tại'));
    assert.equal((text().match(/— Hiện tại/g) || []).length, 1);
  }
});

test('month lookup accepts whitespace and month-first notation without rewriting typing', async () => {
  adapter(config => ok(config, [invoice]));
  await mount(InvoiceScreen);
  const label = 'Tháng (YYYY-MM, để trống để xem tất cả)';
  for (const value of [' 2026 - 11 ', '11 / 2026', '2026 11', '2026/11']) {
    await input(label, value);
    assert.equal(renderer.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === label).props.value, value);
    await press('Tra cứu');
    assert.equal(calls.at(-1).url, '/api/invoices/my-invoice?month=2026-11');
  }
});
test('clearing month immediately restores all invoices and explicit reset clears the field', async () => {
  adapter(config => ok(config, config.url.includes('?month=') ? [invoice] : [invoice, { ...invoice, id: 8, month: '2026-10' }]));
  await mount(InvoiceScreen);
  const label = 'Tháng (YYYY-MM, để trống để xem tất cả)';
  await input(label, '2026-11'); await press('Tra cứu');
  assert.doesNotMatch(text(), /Tháng 2026-10/);
  await input(label, '');
  assert.equal(calls.at(-1).url, '/api/invoices/my-invoice');
  assert.match(text(), /Tháng 2026-10/);
  await input(label, '2026-11'); await press('Tra cứu'); await press('Xóa bộ lọc');
  assert.equal(renderer.root.findAllByType('TextInput')[0].props.value, '');
  assert.match(text(), /Tháng 2026-10/);
});
test('month normalization rejects invalid dates and ambiguous partial input', () => {
  const { normalizeMonth } = require('../src/api/resident.ts');
  assert.equal(normalizeMonth('2/2026'), '2026-02');
  assert.equal(normalizeMonth('  '), '');
  for (const value of ['2026-13', '2026-00', '2026-1x', '11/27/2026', '202611', '2026-', 'abcd']) {
    assert.equal(normalizeMonth(value), null, value);
  }
});
test('password visibility preserves English and Vietnamese passwords exactly in change request', async () => {
  adapter(config => ok(config, config.url.endsWith('change-password') ? null : resident));
  await mount(ProfileScreen, true); await press('Đổi mật khẩu');
  const next = '  Mật khẩu English 107!  ';
  await input('Mật khẩu hiện tại', 'oldpass');
  await input('Mật khẩu mới (6–100 ký tự)', next);
  await input('Nhập lại mật khẩu mới', next);
  await press('Hiện: Mật khẩu mới (6–100 ký tự)');
  const field = renderer.root.findAllByType('TextInput').find(n => n.props.accessibilityLabel === 'Mật khẩu mới (6–100 ký tự)');
  assert.equal(field.props.value, next);
  assert.equal(field.props.secureTextEntry, false);
  assert.equal(field.props.autoCorrect, false);
  assert.equal(field.props.autoCapitalize, 'none');
  await press('Ẩn: Mật khẩu mới (6–100 ký tự)');
  await press('Lưu mật khẩu mới');
  assert.deepEqual(JSON.parse(calls.find(c => c.method === 'post').data), {
    currentPassword: 'oldpass', newPassword: next, confirmPassword: next,
  });
});
test('ticket input preserves Vietnamese composition and English content in submitted payload', async () => {
  adapter(config => ok(config, { id: 99, isDuplicate: false }));
  await mount(CreateTicketScreen);
  for (const value of ['N', 'Nu', 'Nư', 'Nướ', 'Nước']) await input('Danh mục sự cố', value);
  await input('Tiêu đề (không bắt buộc)', 'Ống nước / Water leak');
  await input('Mô tả sự cố', 'Nước rò rỉ ở bếp. Please inspect the kitchen pipe.');
  await press('Gửi báo hỏng');
  const body = JSON.parse(calls.find(c => c.method === 'post').data);
  assert.equal(body.category, 'Nước');
  assert.equal(body.title, 'Ống nước / Water leak');
  assert.equal(body.description, 'Nước rò rỉ ở bếp. Please inspect the kitchen pipe.');
});
test('feedback accepts Vietnamese and English without ASCII conversion', async () => {
  adapter(config => ok(config, config.method === 'post' ? { id: 99 } : []));
  await mount(FeedbackScreen);
  await input('Tiêu đề góp ý', 'Vệ sinh / Cleaning');
  await input('Nội dung góp ý', 'Đề nghị vệ sinh hành lang. Please clean the hallway.');
  await press('Gửi góp ý');
  const body = JSON.parse(calls.find(c => c.method === 'post').data);
  assert.equal(body.title, 'Vệ sinh / Cleaning');
  assert.equal(body.content, 'Đề nghị vệ sinh hành lang. Please clean the hallway.');
});

test('confirm failure (503/network) retries /api/media/confirm with same publicId and intentToken without orphan re-upload', async () => {
  await setAuthToken('resident');
  let confirmAttempts = 0;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  adapter(config => {
    if (config.url === '/api/media/signature') return ok(config, signature);
    if (config.url === '/api/media/confirm') {
      confirmAttempts++;
      if (confirmAttempts === 1) return fail(config, 503, 'Cơ sở dữ liệu tạm gián đoạn.');
      return ok(config, confirmedPhoto);
    }
    if (config.url === '/api/tickets') return ok(config, ticketFixture);
    throw Error('Unexpected request ' + config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } };
  };
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  assert.match(text(), /Cơ sở dữ liệu tạm gián đoạn/);
  assert.match(text(), /chỉ xác nhận với máy chủ/);
  assert.equal(calls.some(c => c.url === '/api/tickets'), false);
  await press('Gửi báo hỏng');
  const sigCalls = calls.filter(c => c.url === '/api/media/signature');
  const confCalls = calls.filter(c => c.url === '/api/media/confirm');
  assert.equal(sigCalls.length, 1);
  assert.equal(cloudCalls.length, 1);
  assert.equal(confCalls.length, 2);
  assert.deepEqual(JSON.parse(confCalls[0].data), JSON.parse(confCalls[1].data));
  assert.equal(JSON.parse(calls.find(c => c.url === '/api/tickets').data).mediaUrl, confirmedPhoto.secureUrl);
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
});

test('dropped network response on confirm recovers via idempotent confirm retry without duplicate upload', async () => {
  await setAuthToken('resident');
  let confirmAttempts = 0;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  adapter(config => {
    if (config.url === '/api/media/signature') return ok(config, signature);
    if (config.url === '/api/media/confirm') {
      confirmAttempts++;
      if (confirmAttempts === 1) throw new axios.AxiosError('Network Error', 'ERR_NETWORK', config);
      return ok(config, confirmedPhoto);
    }
    if (config.url === '/api/tickets') return ok(config, ticketFixture);
    throw Error('Unexpected request ' + config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } };
  };
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  assert.match(text(), /Mất kết nối khi xác nhận tệp/);
  await press('Gửi báo hỏng');
  assert.equal(calls.filter(c => c.url === '/api/media/signature').length, 1);
  assert.equal(cloudCalls.length, 1);
  assert.equal(calls.filter(c => c.url === '/api/media/confirm').length, 2);
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
});

test('expired intent token (400) or 403 on confirm invalidates stale pending state cleanly', async () => {
  await setAuthToken('resident');
  let round = 0;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  adapter(config => {
    if (config.url === '/api/media/signature') {
      round++;
      return ok(config, { ...signature, publicId: 'tickets_u1_' + round, intentToken: 'intent_' + round });
    }
    if (config.url === '/api/media/confirm') {
      if (round === 1) return fail(config, 400, 'Intent Token đã hết hạn.');
      return fail(config, 403, 'Bạn không còn quyền xác nhận tệp.');
    }
    throw Error('Unexpected request ' + config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, headers: {}, data: { public_id: 'apartment/tickets/tickets_u1_' + round, resource_type: 'image' } };
  };
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  assert.match(text(), /Intent Token đã hết hạn/);
  assert.doesNotMatch(text(), /chỉ xác nhận với máy chủ/);
  await press('Gửi báo hỏng');
  assert.equal(calls.filter(c => c.url === '/api/media/signature').length, 2);
  assert.equal(cloudCalls.length, 2);
  assert.match(text(), /không còn quyền xác nhận/);
  assert.doesNotMatch(text(), /chỉ xác nhận với máy chủ/);
  assert.equal(calls.some(c => c.url === '/api/tickets'), false);
});

test('aborting during confirm keeps pending confirm without claiming server rollback', async () => {
  await setAuthToken('resident');
  let rejectStalled;
  let confirmAttempts = 0;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  adapter(config => {
    if (config.url === '/api/media/signature') return ok(config, signature);
    if (config.url === '/api/media/confirm') {
      confirmAttempts++;
      if (confirmAttempts === 1) return new Promise((_, reject) => { rejectStalled = reject; });
      return ok(config, confirmedPhoto);
    }
    if (config.url === '/api/tickets') return ok(config, ticketFixture);
    throw Error('Unexpected request ' + config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } };
  };
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  const sendPress = visibleButton('Gửi báo hỏng').props.onPress;
  await act(async () => { sendPress(); });
  await flush();
  await press('Hủy tải tệp');
  assert.match(text(), /không tự động hoàn tác/);
  await press('Gửi báo hỏng');
  assert.equal(calls.filter(c => c.url === '/api/media/signature').length, 1);
  assert.equal(cloudCalls.length, 1);
  assert.equal(calls.filter(c => c.url === '/api/media/confirm').length, 2);
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
  rejectStalled?.(new Error('canceled'));
});

test('retry after failed ticket POST reuses confirmed secureUrl without extra upload or confirm calls', async () => {
  await setAuthToken('resident');
  let ticketAttempts = 0;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  adapter(config => {
    if (config.url === '/api/media/signature') return ok(config, signature);
    if (config.url === '/api/media/confirm') return ok(config, confirmedPhoto);
    if (config.url === '/api/tickets') {
      ticketAttempts++;
      if (ticketAttempts === 1) return fail(config, 503, 'Lỗi tạm thời khi tạo phiếu.');
      return ok(config, ticketFixture);
    }
    throw Error('Unexpected request ' + config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } };
  };
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  assert.match(text(), /Lỗi tạm thời khi tạo phiếu/);
  await press('Gửi báo hỏng');
  assert.equal(calls.filter(c => c.url === '/api/media/signature').length, 1);
  assert.equal(cloudCalls.length, 1);
  assert.equal(calls.filter(c => c.url === '/api/media/confirm').length, 1);
  assert.equal(calls.filter(c => c.url === '/api/tickets').length, 2);
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
});

test('Decimal money formatting avoids float precision loss and errorMessage maps HTTP statuses safely', () => {
  assert.equal(money('9007199254740993.55'), '9.007.199.254.740.993,55 ₫');
  assert.equal(money('1500000.00'), '1.500.000 ₫');
  assert.equal(money('1234.996'), '1.235 ₫');
  assert.equal(money('1234.50'), '1.234,5 ₫');
  assert.equal(money('-0.00'), '0 ₫');
  assert.equal(money(null), '—');
  assert.equal(money('not-a-number'), '—');
  assert.equal(MediaTransferError.name, 'MediaTransferError');
  for (const [status, pattern] of [[401, /hết hạn/], [403, /quyền/], [404, /Không tìm thấy/], [409, /vừa thay đổi/], [503, /gián đoạn/]]) {
    const err = new axios.AxiosError('raw internal error', 'ERR_BAD_RESPONSE', {}, undefined, { status, data: {} });
    assert.match(errorMessage(err), pattern);
    assert.doesNotMatch(errorMessage(err), /raw internal error/);
  }
});

test('mobile source files contain no CLOUDINARY_API_SECRET or unsigned upload_preset', () => {
  const mobileRoot = path.join(__dirname, '..');
  const files = [path.join(mobileRoot, 'App.tsx')];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(full);
    }
  };
  walk(path.join(mobileRoot, 'src'));
  for (const filePath of files) {
    const src = fs.readFileSync(filePath, 'utf8');
    assert.equal(src.includes('CLOUDINARY_API_SECRET'), false, filePath);
    assert.equal(src.includes('upload_preset'), false, filePath);
  }
});

test('socket stops reconnecting after consecutive short-lived server disconnects (does not reset on connect)', async () => {
  await setAuthToken('resident-secret');
  let refreshed = 0;
  function UpdatesProbe() { useNotificationUpdates(() => { refreshed++; }); return null; }
  await mount(UpdatesProbe);
  const socket = sockets[0];
  assert.ok(socket);
  assert.equal(socket.connects, 1);

  for (let i = 0; i < MAX_SERVER_DISCONNECT_RETRIES; i++) {
    await act(async () => {
      socket.fire('connect');
      socket.fire('disconnect', 'io server disconnect');
    });
  }
  assert.equal(socket.connects, 1 + MAX_SERVER_DISCONNECT_RETRIES);

  // Exceeding the limit even after an immediate 'connect' must not reconnect again.
  await act(async () => {
    socket.fire('connect');
    socket.fire('disconnect', 'io server disconnect');
  });
  assert.equal(socket.connects, 1 + MAX_SERVER_DISCONNECT_RETRIES);
});

test('socket stability window resets server-disconnect budget only after sustained connection', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await setAuthToken('resident-secret');
  function UpdatesProbe() { useNotificationUpdates(() => {}); return null; }
  await mount(UpdatesProbe);
  const socket = sockets[0];

  for (let i = 0; i < MAX_SERVER_DISCONNECT_RETRIES; i++) {
    await act(async () => {
      socket.fire('connect');
      socket.fire('disconnect', 'io server disconnect');
    });
  }
  assert.equal(socket.connects, 1 + MAX_SERVER_DISCONNECT_RETRIES);

  // Simulate stable healthy connection lasting past SOCKET_STABILITY_WINDOW_MS.
  await act(async () => {
    socket.fire('connect');
    t.mock.timers.tick(SOCKET_STABILITY_WINDOW_MS);
  });
  await act(async () => { socket.fire('disconnect', 'io server disconnect'); });
  assert.equal(socket.connects, 2 + MAX_SERVER_DISCONNECT_RETRIES);
});

test('socket re-initializes on user token change while foreground, ignores old socket events, and avoids duplicate focus/appstate listeners', async () => {
  await setAuthToken('token-user-a');
  let refreshed = 0;
  function UpdatesProbe() { useNotificationUpdates(() => { refreshed++; }); return null; }
  await mount(UpdatesProbe);
  assert.equal(sockets.length, 1);
  const socketA = sockets[0];
  assert.deepEqual(socketA.options.auth, { token: 'token-user-a' });

  // Redundant 'active' event with same token must not spawn duplicate socket.
  await setAppState('active');
  assert.equal(sockets.length, 1);

  // Switch User A -> User B while still foreground and focused.
  await act(async () => { await setAuthToken('token-user-b'); });
  await flush();
  assert.equal(socketA.disconnected, true);
  assert.equal(socketA.events.size, 0);
  assert.equal(sockets.length, 2);
  const socketB = sockets[1];
  assert.deepEqual(socketB.options.auth, { token: 'token-user-b' });

  // Events fired on stale socketA must never trigger refresh or reconnect.
  const connectsBefore = socketA.connects;
  const refreshedBefore = refreshed;
  await act(async () => {
    socketA.fire('connect');
    socketA.fire('notification:new', { title: 'stale' });
    socketA.fire('disconnect', 'io server disconnect');
  });
  assert.equal(socketA.connects, connectsBefore);
  assert.equal(refreshed, refreshedBefore);

  // Background -> foreground creates single new socket for User B; focus/unfocus cleans up cleanly.
  await setAppState('background');
  assert.equal(socketB.disconnected, true);
  assert.equal(socketB.events.size, 0);
  await setAppState('active');
  assert.equal(sockets.length, 3);
  assert.deepEqual(sockets[2].options.auth, { token: 'token-user-b' });

  // Token clear stops socket completely without reconnecting.
  await act(async () => { await clearAuthToken(); });
  assert.equal(sockets[2].disconnected, true);
  assert.equal(sockets[2].events.size, 0);
  assert.equal(sockets.length, 3);

  // Unfocus first probe cleanly, then mount second focus cycle.
  await act(async () => renderer.unmount());
  renderer = null;
  await setAuthToken('token-user-c');
  await mount(UpdatesProbe);
  assert.equal(sockets.length, 4);
  const socketC = sockets[3];
  await act(async () => renderer.unmount());
  renderer = null;
  assert.equal(socketC.disconnected, true);
  assert.equal(socketC.events.size, 0);
});

test('pending media persists across simulated app restart and recovers via confirm-only without re-upload or leaking JWT', async () => {
  await setAuthToken('user-a-secret-jwt-token');
  let confirmAttempts = 0;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  adapter(config => {
    if (config.url === '/api/media/signature') return ok(config, signature);
    if (config.url === '/api/media/confirm') {
      confirmAttempts++;
      if (confirmAttempts <= 2) return fail(config, 503, 'Database bận tạm thời.');
      return ok(config, confirmedPhoto);
    }
    if (config.url === '/api/tickets') return ok(config, ticketFixture);
    throw Error('Unexpected request ' + config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } };
  };

  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  assert.equal(cloudCalls.length, 1);

  const rawStored = memory.get('@apartment-management/pending-ticket-media');
  assert.ok(rawStored);
  assert.equal(rawStored.includes('user-a-secret-jwt-token'), false);
  assert.equal(rawStored.includes('CLOUDINARY_API_SECRET'), false);

  // Force-stop / unmount app while keeping same session token in storage.
  await act(async () => renderer.unmount());
  renderer = null;

  // Switching to User B must never recover User A's pending attachment.
  await setAuthToken('user-b-different-jwt');
  assert.equal(await loadPendingMedia(), null);
  assert.equal(memory.get('@apartment-management/pending-ticket-media'), undefined);

  // Re-test valid restart recovery with same User A session token.
  await setAuthToken('user-a-secret-jwt-token');
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  await act(async () => renderer.unmount());
  renderer = null;

  await mount(CreateTicketScreen);
  await flush();
  assert.match(text(), /Đã khôi phục tệp đính kèm chưa xác nhận/);
  // Confirm directly without re-uploading!
  await press('Xác nhận tệp đã tải');
  assert.equal(cloudCalls.length, 2); // still 1 per prior upload, 0 new upload on recovery!
  assert.equal(calls.filter(c => c.url === '/api/media/signature').length, 2);
  assert.match(text(), /Đã xác nhận tệp đính kèm/);
  const waitingRaw = memory.get('@apartment-management/pending-ticket-media');
  assert.ok(waitingRaw);
  const waitingRecord = JSON.parse(waitingRaw);
  assert.equal(waitingRecord.stage, 'confirmed_waiting_ticket');
  assert.equal(waitingRecord.confirmed.secureUrl, confirmedPhoto.secureUrl);
  assert.equal(waitingRaw.includes('test-intent'), false);

  // Submit ticket reuses the confirmed URL immediately and clears recovery record on 200.
  await fillTicket();
  await press('Gửi báo hỏng');
  assert.equal(cloudCalls.length, 2);
  assert.equal(calls.filter(c => c.url === '/api/media/confirm').length, 3);
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
  assert.equal(memory.get('@apartment-management/pending-ticket-media'), undefined);
});

test('confirmed_waiting_ticket persists across Ticket API failure, app force-stop, restart, and user removal', async () => {
  await setAuthToken('resident-confirmed-jwt');
  let ticketAttempts = 0;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  adapter(config => {
    if (config.url === '/api/media/signature') return ok(config, signature);
    if (config.url === '/api/media/confirm') return ok(config, confirmedPhoto);
    if (config.url === '/api/tickets') {
      ticketAttempts++;
      if (ticketAttempts === 1) return fail(config, 503, 'Lỗi tạo phiếu tạm thời.');
      return ok(config, ticketFixture);
    }
    throw Error('Unexpected ' + config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } };
  };

  await mount(CreateTicketScreen);
  await fillTicket();
  await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  // Ticket failed with 503 -> recovery record MUST remain confirmed_waiting_ticket
  assert.match(text(), /Lỗi tạo phiếu tạm thời/);
  const savedAfterFail = JSON.parse(memory.get('@apartment-management/pending-ticket-media'));
  assert.equal(savedAfterFail.stage, 'confirmed_waiting_ticket');
  assert.equal(savedAfterFail.confirmed.secureUrl, confirmedPhoto.secureUrl);

  // Simulate force-stop before Ticket creation succeeds, with stale Intent Token expired
  await act(async () => renderer.unmount());
  renderer = null;

  // Cold restart: even if /signature or /confirm are disabled (intent expired), ticket submission must work using recovered confirmed asset
  adapter(config => {
    if (config.url === '/api/tickets') return ok(config, ticketFixture);
    throw Error('Should not re-upload or re-confirm after confirmed_waiting_ticket recovery: ' + config.url);
  });
  await mount(CreateTicketScreen);
  await flush();
  assert.match(text(), /Đã khôi phục tệp đính kèm đã xác nhận từ phiên trước/);
  assert.doesNotMatch(text(), /Xác nhận tệp đã tải/);
  await fillTicket();
  await press('Gửi báo hỏng');
  assert.equal(cloudCalls.length, 1);
  assert.equal(calls.filter(c => c.url === '/api/media/signature').length, 1);
  assert.equal(calls.filter(c => c.url === '/api/media/confirm').length, 1);
  const ticketPosts = calls.filter(c => c.url === '/api/tickets');
  assert.equal(ticketPosts.length, 2);
  assert.equal(JSON.parse(ticketPosts[1].data).mediaUrl, confirmedPhoto.secureUrl);
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
  assert.equal(memory.get('@apartment-management/pending-ticket-media'), undefined);

  // Explicit user removal deletes confirmed_waiting_ticket recovery state safely
  adapter(config => {
    if (config.url === '/api/media/signature') return ok(config, signature);
    if (config.url === '/api/media/confirm') return ok(config, confirmedPhoto);
    if (config.url === '/api/tickets') return fail(config, 503, 'Lỗi mạng');
    throw Error('Unexpected ' + config.url);
  });
  await press('Tạo phiếu khác');
  await fillTicket();
  await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  assert.ok(memory.get('@apartment-management/pending-ticket-media'));
  await press('Bỏ tệp đính kèm');
  await flush();
  assert.equal(memory.get('@apartment-management/pending-ticket-media'), undefined);
});

test('corrupted recovery storage and storage I/O failures fail safely without blocking CreateTicketScreen', async () => {
  await setAuthToken('resident-safe-jwt');
  memory.set('@apartment-management/pending-ticket-media', '{invalid-json');
  assert.equal(await loadPendingMedia(), null);
  assert.equal(memory.get('@apartment-management/pending-ticket-media'), undefined);

  const origGet = storage.getItem;
  const origSet = storage.setItem;
  storage.getItem = async () => { throw new Error('Disk read error'); };
  storage.setItem = async () => { throw new Error('Disk write error'); };
  try {
    adapter(config => {
      if (config.url === '/api/tickets') return ok(config, ticketFixture);
      throw Error('Unexpected ' + config.url);
    });
    await mount(CreateTicketScreen);
    await flush();
    await fillTicket();
    await press('Gửi báo hỏng');
    assert.match(text(), /Đã tiếp nhận phiếu #42/);
  } finally {
    storage.getItem = origGet;
    storage.setItem = origSet;
  }
});

test('expired intent token on recovered pending media clears storage and requests fresh upload intent', async () => {
  await setAuthToken('user-a-jwt');
  let round = 0;
  pickerResult = { canceled: false, assets: [{ uri: photo.uri, type: 'image', mimeType: 'image/jpeg', fileSize: 1024 }] };
  adapter(config => {
    if (config.url === '/api/media/signature') { round++; return ok(config, signature); }
    if (config.url === '/api/media/confirm') {
      if (round === 1) return fail(config, 503, 'Mạng chập chờn.');
      return fail(config, 400, 'Intent Token đã hết hạn.');
    }
    throw Error('Unexpected ' + config.url);
  });
  uploadClient.defaults.adapter = async config => {
    cloudCalls.push(config);
    return { config, status: 200, headers: {}, data: { public_id: confirmedPhoto.publicId, resource_type: 'image' } };
  };
  await mount(CreateTicketScreen); await fillTicket(); await press('Chọn ảnh hoặc video');
  await press('Gửi báo hỏng');
  await act(async () => renderer.unmount());
  renderer = null;

  await mount(CreateTicketScreen);
  await flush();
  // Next confirm attempt returns 400 expired intent token
  adapter(config => {
    if (config.url === '/api/media/confirm') return fail(config, 400, 'Intent Token đã hết hạn.');
    throw Error('Unexpected ' + config.url);
  });
  await press('Xác nhận tệp đã tải');
  assert.match(text(), /Intent Token đã hết hạn/);
  assert.equal(memory.get('@apartment-management/pending-ticket-media'), undefined);
  await clearPendingMedia();
});

test('money() enforces strict Decimal string safety and rejects unsafe JS numbers', () => {
  assert.equal(money('999999999999999999.99'), '999.999.999.999.999.999,99 ₫');
  assert.equal(money('-1234.505'), '-1.234,51 ₫');
  assert.equal(money('-0.004'), '0 ₫');
  assert.equal(money(-0), '0 ₫');
  assert.equal(money(0), '0 ₫');
  assert.equal(money(Number.MAX_SAFE_INTEGER), '9.007.199.254.740.991 ₫');
  // Unsafe JS numbers must be rejected rather than formatted with corrupted precision.
  assert.equal(money(Number.MAX_SAFE_INTEGER + 2), '—');
  assert.equal(money(-Number.MAX_SAFE_INTEGER - 2), '—');
  assert.equal(money(Number.NaN), '—');
  assert.equal(money(Number.POSITIVE_INFINITY), '—');
  assert.equal(money(1e21), '—');
  for (const malformed of ['', '   ', '1e5', '12.3.4', '1,000', null, undefined]) {
    assert.equal(money(malformed), '—', String(malformed));
  }
});

// =========================================================================
// PROMPT 03 REGRESSION TESTS — SECURE STORE, IDEMPOTENCY, AUTH, B01 VIETQR
// =========================================================================
const { createSecureTokenStorage, SECURE_AUTH_TOKEN_KEY, LEGACY_ASYNC_AUTH_TOKEN_KEY } = require('../src/api/secureTokenStorage.ts');
const { MaintenanceScreen } = require('../src/navigation/AppNavigator.tsx');
const { clearPendingTicketSubmission } = require('../src/api/ticketIdempotency.ts');

test('createSecureTokenStorage stores JWT in SecureStore, migrates legacy AsyncStorage plaintext, and clears both', async () => {
  const secureStorage = createSecureTokenStorage();
  // Seed legacy plaintext AsyncStorage key
  memory.set(LEGACY_ASYNC_AUTH_TOKEN_KEY, 'legacy-jwt-token');
  const migrated = await secureStorage.getItem();
  assert.equal(migrated, 'legacy-jwt-token');
  assert.equal(secureMemory.get(SECURE_AUTH_TOKEN_KEY), 'legacy-jwt-token');
  assert.equal(memory.has(LEGACY_ASYNC_AUTH_TOKEN_KEY), false);

  await secureStorage.setItem('ignored', 'fresh-secure-jwt');
  assert.equal(secureMemory.get(SECURE_AUTH_TOKEN_KEY), 'fresh-secure-jwt');
  assert.equal(memory.has(LEGACY_ASYNC_AUTH_TOKEN_KEY), false);

  await secureStorage.removeItem();
  assert.equal(secureMemory.has(SECURE_AUTH_TOKEN_KEY), false);
  assert.equal(memory.has(LEGACY_ASYNC_AUTH_TOKEN_KEY), false);
});

test('signOut calls POST /api/auth/logout before clearing local token and tolerates offline logout failure', async () => {
  await setAuthToken('active-jwt');
  const logoutHeaders = [];
  adapter(config => {
    if (config.url === '/api/auth/logout') {
      logoutHeaders.push(config.headers.get('Authorization'));
      return ok(config, null);
    }
    return ok(config, resident);
  });
  await mount(() => null, true);
  await act(async () => auth.signOut());
  assert.deepEqual(logoutHeaders, ['Bearer active-jwt']);
  assert.equal(await getAuthToken(), null);

  // Offline logout failure still clears local token cleanly
  await setAuthToken('offline-jwt');
  adapter(() => Promise.reject(new axios.AxiosError('Network Error', 'ERR_NETWORK', {}, undefined, undefined)));
  await act(async () => auth.signOut());
  assert.equal(await getAuthToken(), null);
});

test('403 ACCOUNT_DEACTIVATED clears session cleanly and displays notice on AuthScreen', async () => {
  await setAuthToken('deactivated-jwt');
  adapter(config => fail(config, 403, 'Tài khoản đã bị vô hiệu hóa. Vui lòng liên hệ Quản trị viên.'));
  await mount(AuthScreen, true);
  await flush();
  assert.equal(await getAuthToken(), null);
  assert.equal(auth.user, null);
  assert.equal(auth.restoreError, '');
  assert.match(text(), /vô hiệu hóa/);
});

test('validatePassword rejects whitespace-only and >72 UTF-8 byte Vietnamese passwords while preserving valid spacing', () => {
  assert.ok(validatePassword('old', '      ', '      '));
  assert.ok(validatePassword('old', 'ề'.repeat(25), 'ề'.repeat(25))); // 75 bytes UTF-8 > 72
  assert.equal(validatePassword('old', '  Mật khẩu English 107!  ', '  Mật khẩu English 107!  '), null);
});

test('ticket Idempotency-Key reuses key on retry & restart, rotates on payload change, and handles 409 Retry-After vs mismatch', async () => {
  await clearPendingTicketSubmission();
  await setAuthToken('resident-idem-jwt');
  const sentKeys = [];
  let attempt = 0;

  adapter(config => {
    if (config.url === '/api/tickets') {
      attempt++;
      sentKeys.push(config.headers.get('Idempotency-Key'));
      if (attempt === 1) return fail(config, 503, 'Dịch vụ tạm gián đoạn.');
      if (attempt === 2) return fail(config, 409, 'Đang xử lý.', { 'retry-after': '2' });
      if (attempt === 3) return ok(config, ticketFixture, undefined, { 'idempotency-replayed': 'true' });
      return ok(config, { ...ticketFixture, id: 43 });
    }
    throw Error('Unexpected ' + config.url);
  });

  await mount(CreateTicketScreen);
  await input('Danh mục sự cố', 'Nước');
  await input('Mô tả sự cố', 'Ống nước bị rò rỉ mạnh');
  await press('Gửi báo hỏng'); // Attempt 1 -> 503
  assert.match(sentKeys[0], /^tkt-[A-Za-z0-9._:-]+$/);
  assert.ok(memory.get('@apartment-management/pending-ticket-idempotency'));

  // Simulate app restart before retrying
  await act(async () => renderer.unmount());
  renderer = null;
  await mount(CreateTicketScreen);
  await flush();

  // Attempt 2 -> 409 with Retry-After: 2 keeps exact same key and shows wait guidance
  await press('Gửi báo hỏng');
  assert.equal(sentKeys[1], sentKeys[0]);
  assert.match(text(), /2 giây/);

  // Attempt 3 -> Replayed 200 clears pending idempotency record
  await press('Gửi báo hỏng');
  assert.equal(sentKeys[2], sentKeys[0]);
  assert.match(text(), /Đã tiếp nhận phiếu #42/);
  assert.equal(memory.get('@apartment-management/pending-ticket-idempotency'), undefined);

  // Deliberately creating a second ticket generates a new key; editing payload before retry rotates key
  await press('Tạo phiếu khác');
  await input('Danh mục sự cố', 'Điện');
  await input('Mô tả sự cố', 'Đèn hành lang bị tắt');
  await press('Gửi báo hỏng');
  assert.notEqual(sentKeys[3], sentKeys[0]);
  await clearPendingTicketSubmission();
});

test('errorMessage handles 429 Retry-After and InvoiceScreen renders B01 transfer fields, friendly 503, and Pager pagination', async () => {
  const rateErr = new axios.AxiosError('Too Many', 'ERR_BAD_RESPONSE', {}, undefined, {
    status: 429, headers: { 'retry-after': '19' }, data: {},
  });
  assert.match(errorMessage(rateErr), /19 giây/);

  const page1Invoices = Array.from({ length: 20 }, (_, i) => ({ ...invoice, id: i + 1, month: `2026-${String((i % 12) + 1).padStart(2, '0')}` }));
  const page2Invoice = { ...invoice, id: 21, month: '2025-01' };
  adapter(config => {
    if (config.url.includes('/vietqr')) {
      if (config.url.includes('/21/vietqr')) {
        return fail(config, 503, 'Chưa cấu hình BQL_BANK_ID hoặc ALLOW_DEMO_VIETQR');
      }
      return ok(config, {
        invoiceId: 1, remainingAmount: '100.00', paidAmount: '30.00', isFullyPaid: false,
        bankId: 'VCB', accountNo: '1020304050', accountName: 'BAN QUAN LY CHUNG CU',
        transferContent: 'A101 2026-02', vietQrUrl: 'https://img.vietqr.io/test.png',
      });
    }
    if (config.url.includes('page=2')) {
      return ok(config, [page2Invoice], { page: 2, limit: 20, total: 21, totalPages: 2 });
    }
    return ok(config, page1Invoices, { page: 1, limit: 20, total: 21, totalPages: 2 });
  });

  await mount(InvoiceScreen);
  // Pager lets resident move to page 2
  assert.match(text(), /Trang 1 \/ 2/);
  await press('Sau');
  assert.match(text(), /Tháng 2025-01/);
  // Open 503 invoice: env var names are hidden behind friendly resident guidance
  await press('Xem chi tiết và thanh toán');
  assert.match(text(), /liên hệ Ban quản lý/);
  assert.equal(text().includes('BQL_BANK_ID'), false);
  await press('Đóng chi tiết');

  // Return to page 1 and verify structured B01 transfer details render cleanly
  await press('Trước');
  const firstOpen = renderer.root.findAllByType('Pressable').find(n => n.findAllByType('Text').some(t => t.props.children === 'Xem chi tiết và thanh toán'));
  await act(async () => firstOpen.props.onPress());
  assert.match(text(), /VCB/);
  assert.match(text(), /1020304050/);
  assert.match(text(), /BAN QUAN LY CHUNG CU/);
  assert.match(text(), /A101 2026-02/);
});

test('Socket auth:revoked halts reconnects and MaintenanceScreen avoids nested Modal', async () => {
  sockets.length = 0;
  await setAuthToken('socket-jwt');
  let refreshes = 0;
  function SocketHarness() { useNotificationUpdates(() => { refreshes++; }); return null; }
  await mount(SocketHarness);
  await flush();
  assert.equal(sockets.length, 1);
  await act(async () => {
    sockets[0].fire('auth:revoked', { reason: 'SESSION_REVOKED' });
    sockets[0].fire('disconnect', 'io server disconnect');
  });
  assert.equal(sockets[0].connects, 1);

  await mount(MaintenanceScreen);
  await press('Báo sự cố');
  assert.equal(renderer.root.findAllByType('Modal').length, 0);
  await press('Quay lại');
  assert.match(text(), /Hỗ trợ sửa chữa/);
});
