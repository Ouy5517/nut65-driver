const vendorId = 0x342d;
const productIds = [0xe51a, 0xe545];
const rawUsagePage = 0xff60;
const rawUsage = 0x61;

export const SET = 0x07;
export const GET = 0x08;
export const SAVE = 0x09;
export const LIGHTING = 0x03;
export const VENDOR = 0x00;

function isNut65(device) {
  return device.vendorId === vendorId && productIds.includes(device.productId) &&
    device.collections.some(({usagePage, usage}) => usagePage === rawUsagePage && usage === rawUsage);
}

export async function findKeyboard(hid) {
  const authorized = await hid.getDevices();
  const known = authorized.find(isNut65);
  if (known) return known;

  const devices = await hid.requestDevice({
    filters: productIds.map(productId => ({vendorId, productId, usagePage: rawUsagePage, usage: rawUsage})),
  });
  return devices.find(isNut65);
}

export function report(session, bytes, replyLength = 0) {
  const {device, controller} = session;
  const {signal} = controller;
  if (signal.aborted || !device.opened) return Promise.reject(new Error('键盘连接已断开。'));

  const buffer = new Uint8Array(32);
  buffer.set(bytes);

  return new Promise((resolve, reject) => {
    function finish(error, value) {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      device.removeEventListener('inputreport', receive);
      if (error) reject(error);
      else resolve(value);
    }

    function abort() {
      finish(new Error('键盘连接已断开。'));
    }

    function receive(event) {
      const data = event.data;
      if (data.byteLength >= replyLength &&
          data.getUint8(0) === bytes[0] &&
          data.getUint8(1) === bytes[1] &&
          data.getUint8(2) === bytes[2]) {
        finish(null, new Uint8Array(data.buffer, data.byteOffset + 3, replyLength - 3).slice());
      }
    }

    const timer = setTimeout(() => finish(new Error(replyLength ? '键盘读取超时。' : '键盘发送超时。')), 900);
    signal.addEventListener('abort', abort);
    if (replyLength) device.addEventListener('inputreport', receive);
    device.sendReport(0, buffer).then(() => {
      if (!replyLength) finish();
    }, finish);
  });
}
