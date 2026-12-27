import {findKeyboard, report, SET, GET, SAVE, LIGHTING, VENDOR} from './lighting-hid.mjs';

const DIRECT = 45;
const SOLID = 1;
const PHYSICAL_LABELS = [
  ['Esc', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Back', 'Del'],
  ['Tab', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\', 'PgUp'],
  ['Caps', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'Enter', 'PgDn'],
  ['Shift', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', 'Shift', '↑', 'End'],
  ['Ctrl', 'Win', 'Alt', 'Space', 'Alt', 'Fn', '←', '↓', '→'],
];

const PRESETS = [
  ['红色', 0, 255], ['橙色', 21, 255], ['黄色', 42, 255], ['黄绿', 64, 255],
  ['绿色', 85, 255], ['春绿', 106, 255], ['青色', 128, 255], ['天蓝', 149, 255],
  ['蓝色', 170, 255], ['靛紫', 192, 255], ['品红', 213, 255], ['玫红', 234, 255],
  ['白色', 0, 0], ['浅红', 0, 120], ['浅青', 128, 120],
];

const FIELDS = [
  {id: 2, names: ['effect']},
  {id: 1, names: ['brightness']},
  {id: 3, names: ['speed']},
  {id: 4, names: ['hue', 'saturation']},
];

const $ = (id) => document.getElementById(id);
const effectNames = new Map();
const positions = [];
const logLines = [];
let session = null;
let settings = null;
let previousEffect = null;
let modeNeedsSave = false;
let settingsNeedSave = false;
let stripMode = null;
let busy = false;
let definitionReady = false;
let disconnectCount = 0;

function announce(message, error = false) {
  const activity = $('activity');
  activity.textContent = message;
  activity.toggleAttribute('data-error', error);
  logLines.unshift('[' + new Date().toLocaleTimeString('zh-CN', {hour12: false}) + '] ' + message);
  if (logLines.length > 40) logLines.pop();
  $('log').textContent = logLines.join('\n');
}

function readDraft() {
  return Object.fromEntries(FIELDS.flatMap(({names}) => names.map(name => [name, Number($(name).value)])));
}

function hasEdits() {
  if (!settings) return false;
  const draft = readDraft();
  return Object.keys(draft).some(name => draft[name] !== settings[name]);
}

function setForm(values) {
  for (const {names} of FIELDS) {
    for (const name of names) {
      const input = $(name);
      if (name === 'effect' && values && !Array.from(input.options).some(option => option.value === String(values.effect))) {
        input.add(new Option('未知灯效 · ' + values.effect, values.effect));
      }
      input.value = values ? values[name] : (name === 'effect' ? '' : 0);
      if (name !== 'effect') $(name + 'Value').value = values ? values[name] : '—';
    }
  }
}

function clearPreview() {
  for (const {button} of positions) {
    button.style.removeProperty('--key-fill');
    button.style.removeProperty('--key-ink');
  }
}

function acceptSettings(values) {
  const before = settings?.effect;
  if (before !== values.effect) {
    clearPreview();
    if (values.effect === DIRECT && before != null) previousEffect = before;
    if (values.effect !== DIRECT) {
      previousEffect = null;
    }
  }
  settings = values;
  setForm(values);
}

function forgetDevice() {
  session?.controller.abort();
  session = null;
  settings = null;
  previousEffect = null;
  stripMode = null;
  modeNeedsSave = false;
  settingsNeedSave = false;
  setForm(null);
  clearPreview();
}

function render() {
  const connected = Boolean(session);
  const ready = connected && Boolean(settings);
  const direct = settings?.effect === DIRECT;
  const editable = ready && !busy;
  const dirty = ready && hasEdits();
  const canPaint = editable && direct;
  const needsSave = dirty || modeNeedsSave || settingsNeedSave;

  const deviceStatus = $('deviceStatus');
  const deviceName = session?.device.productName || 'NUT65';
  deviceStatus.textContent = connected ? '已连接 ' + deviceName : '未连接';
  deviceStatus.title = deviceStatus.textContent;
  deviceStatus.toggleAttribute('data-connected', connected);

  $('connectButton').disabled = busy || !definitionReady;
  $('connectButton').textContent = connected ? '重新连接' : '连接键盘';
  $('connectButton').classList.toggle('button-primary', !connected);
  $('readButton').disabled = busy || !connected;
  $('settingsFields').disabled = !editable;
  $('saveButton').disabled = !editable || !needsSave;
  $('saveButton').classList.toggle('button-primary', ready && needsSave);
  $('modeButton').disabled = !editable || dirty || settingsNeedSave;
  $('modeButton').classList.toggle('button-primary', ready && !needsSave && !direct);
  $('modeButton').textContent = direct
    ? (previousEffect == null ? '切回常亮' : '恢复原灯效')
    : '进入逐键模式';
  $('modeHint').textContent = ready
    ? (direct ? '逐键模式 · 45' : '当前灯效 · ' + (effectNames.get(settings.effect) || settings.effect))
    : (connected ? '等待键盘回报当前灯效。' : '连接后即可查看当前灯效模式。');
  $('saveStatus').textContent = ready
    ? (dirty ? '有未保存的更改。' : needsSave ? '灯效已应用，可保存到键盘。' : '参数已与键盘同步。')
    : (connected ? '重新读取成功后可修改参数。' : '连接时自动读取参数。');
  $('fillButton').disabled = !canPaint;
  $('clearButton').disabled = !canPaint;

  for (const {button} of positions) button.setAttribute('aria-disabled', String(!canPaint));
  for (const [id, value] of [['stripFollow', 1], ['stripOff', 0]]) {
    $(id).disabled = !editable;
    $(id).setAttribute('aria-pressed', String(stripMode === value));
  }
}

async function operate(message, action) {
  if (busy) return;
  const startedAtDisconnectCount = disconnectCount;
  busy = true;
  announce(message);
  render();
  try {
    await action(session);
  } catch (error) {
    if (disconnectCount === startedAtDisconnectCount) announce(error.message || String(error), true);
  } finally {
    busy = false;
    render();
  }
}

async function readFirmware(active) {
  const values = {};
  for (const {id, names} of FIELDS) {
    const reply = await report(active, [GET, LIGHTING, id], 3 + names.length);
    names.forEach((name, index) => { values[name] = reply[index]; });
  }
  return values;
}

async function refreshFirmware(active) {
  try {
    acceptSettings(await readFirmware(active));
    announce('已读取当前灯效和参数。');
  } catch (error) {
    settings = null;
    setForm(null);
    throw new Error(error.message + ' 请确认当前是有线模式。部分固件需按 Fn+Y 切到 VIA 后重新读取。');
  }
}

async function connect(active) {
  if (!navigator.hid) throw new Error('当前环境无法使用键盘接口。请从 NUT65 桌面应用打开。');
  forgetDevice();
  render();
  if (active?.device.opened) await active.device.close().catch(() => {});
  const device = await findKeyboard(navigator.hid);
  if (!device) throw new Error('未找到 NUT65。请确认 USB 有线连接（Fn+T），并关闭其他灯效工具。');
  if (!device.opened) await device.open();
  session = {device, controller: new AbortController()};
  await refreshFirmware(session);
}

async function saveFirmware(active) {
  const desired = readDraft();
  let actual;
  try {
    for (const {id, names} of FIELDS) {
      if (names.some(name => desired[name] !== settings[name])) {
        settingsNeedSave = true;
        await report(active, [SET, LIGHTING, id, ...names.map(name => desired[name])]);
      }
    }
    actual = await readFirmware(active);
  } catch (error) {
    settings = null;
    setForm(null);
    throw new Error(error.message + ' 保存结果未确认，请重新读取。');
  }
  acceptSettings(actual);

  if (Object.keys(desired).some(name => desired[name] !== actual[name])) {
    throw new Error('回读值与设定不同，已显示键盘的当前值。未发送保存指令。');
  }
  try {
    await report(active, [SAVE, LIGHTING]);
  } catch (error) {
    throw new Error(error.message + ' 保存指令发送失败，可重试保存。');
  }
  modeNeedsSave = false;
  settingsNeedSave = false;
  announce('已核对键盘当前参数并发送保存指令。');
}

async function switchMode(active) {
  const current = settings;
  const target = current.effect === DIRECT ? (previousEffect ?? SOLID) : DIRECT;
  if (target === DIRECT) previousEffect = current.effect;
  let actual;
  try {
    await report(active, [SET, LIGHTING, 2, target]);
    [actual] = await report(active, [GET, LIGHTING, 2], 4);
  } catch (error) {
    settings = null;
    setForm(null);
    throw new Error(error.message + ' 模式未确认，请重新读取。');
  }
  acceptSettings({...current, effect: actual});
  if (actual !== target) throw new Error('键盘未切换到目标灯效。已显示回读的模式。');
  modeNeedsSave = true;
  announce(target === DIRECT
    ? '已进入逐键模式。选择画笔后点击键帽或灯带。'
    : '已恢复灯效 · ' + (effectNames.get(target) || target) + '。');
}

function previewColor(hue, saturation) {
  const phase = (hue / 255 * 6) % 6;
  const chroma = saturation / 255;
  const secondary = chroma * (1 - Math.abs(phase % 2 - 1));
  const rgb = [
    [chroma, secondary, 0], [secondary, chroma, 0], [0, chroma, secondary],
    [0, secondary, chroma], [secondary, 0, chroma], [chroma, 0, secondary],
  ][Math.floor(phase)].map(channel => channel + 1 - chroma);
  const linear = rgb.map(channel => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4);
  const luminance = .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
  return {
    fill: 'rgb(' + rgb.map(channel => Math.round(channel * 255)).join(' ') + ')',
    ink: luminance > .179 ? '#08090a' : '#ffffff',
  };
}

function brushValues() {
  return [Number($('brushHue').value), Number($('brushSat').value)];
}

function updateBrush() {
  const [hue, saturation] = brushValues();
  $('brushPreview').style.background = previewColor(hue, saturation).fill;
  $('brushHueValue').value = hue;
  $('brushSatValue').value = saturation;
  PRESETS.forEach(([, h, s], index) => {
    $('swatches').children[index].setAttribute('aria-pressed', String(hue === h && saturation === s));
  });
}

async function paint(active, targets, clear = false) {
  const [hue, saturation] = clear ? [0, 0] : brushValues();
  for (const [index, {row, col}] of targets.entries()) {
    if (targets.length > 1 && index % 8 === 0) {
      $('activity').textContent = '正在发送逐键颜色（' + index + ' / ' + targets.length + '）';
    }
    await report(active, [SET, VENDOR, 0x03, 0x00, row, col, saturation, hue]);
  }
  await report(active, [SET, VENDOR, 0x02, 0, 0, 0, 0, 0]);
  if (clear) {
    clearPreview();
    announce('已发送清除逐键颜色指令。');
    return;
  }
  const color = previewColor(hue, saturation);
  for (const {button} of targets) {
    button.style.setProperty('--key-fill', color.fill);
    button.style.setProperty('--key-ink', color.ink);
  }
  announce(targets.length > 1 ? '逐键颜色已发送 · ' + targets.length + ' 个位置。' : '已发送 ' + targets[0].label + ' 的颜色。');
}

function setStrip(value) {
  operate('正在设置前置灯带…', async active => {
    await report(active, [SET, VENDOR, 0x01, value]);
    stripMode = value;
    announce(value ? '已发送灯带跟随指令。' : '已发送灯带关闭指令。');
  });
}

function focusPosition(position, focus = true) {
  for (const {button} of positions) button.tabIndex = button === position.button ? 0 : -1;
  if (focus) position.button.focus();
}

function moveFocus(event) {
  const current = positions.find(({button}) => button === event.target);
  if (!current) return;
  const row = positions.filter(position => position.row === current.row);
  let next;
  switch (event.key) {
    case 'ArrowLeft': next = row[row.indexOf(current) - 1]; break;
    case 'ArrowRight': next = row[row.indexOf(current) + 1]; break;
    case 'Home': next = row[0]; break;
    case 'End': next = row.at(-1); break;
    case 'ArrowUp':
    case 'ArrowDown': {
      const targetRow = current.row + (event.key === 'ArrowUp' ? -1 : 1);
      const candidates = positions.filter(position => position.row === targetRow);
      next = candidates.sort((a, b) => Math.abs(a.center - current.center) - Math.abs(b.center - current.center))[0];
      break;
    }
    default: return;
  }
  event.preventDefault();
  if (next) focusPosition(next);
}

function addPosition(source, label, layout) {
  const {row, col, x, y, w, h} = source;
  const button = document.createElement('button');
  const strip = row === 5;
  button.type = 'button';
  button.className = strip ? 'light-segment' : 'keyboard-key';
  button.setAttribute('aria-label', label);
  button.title = label;
  if (!strip) {
    button.textContent = label;
    for (const [property, value] of [['x', x / layout.width], ['y', y / 5], ['w', w / layout.width], ['h', h / 5]]) {
      button.style.setProperty('--' + property, value * 100 + '%');
    }
  }
  const position = {row, col, center: strip ? (col + .5) * layout.width / 15 : x + w / 2, label, button};
  positions.push(position);
  button.addEventListener('click', () => {
    focusPosition(position, false);
    if (!busy && settings?.effect === DIRECT) operate('正在发送颜色…', active => paint(active, [position]));
  });
  $(strip ? 'strip' : 'keys').appendChild(button);
}

function buildKeyboard(layout) {
  PHYSICAL_LABELS.forEach((labels, row) => {
    const keys = layout.keys.filter(key => key.row === row).sort((a, b) => a.col - b.col);
    keys.forEach((key, index) => addPosition(key, labels[index] || '按键 ' + (index + 1), layout));
  });
  layout.keys.filter(key => key.row === 5).sort((a, b) => a.col - b.col).forEach(key => {
    addPosition(key, '灯带第 ' + (key.col + 1) + ' 段', layout);
  });
  focusPosition(positions[0], false);
  $('surface').addEventListener('keydown', moveFocus);
}

async function initialize() {
  render();
  document.querySelectorAll('#settingsFields input, #effect').forEach(input => input.addEventListener('input', () => {
    if (input.id !== 'effect') $(input.id + 'Value').value = input.value;
    render();
  }));

  PRESETS.forEach(([label, hue, saturation]) => {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'swatch';
    swatch.title = label;
    swatch.setAttribute('aria-label', label);
    swatch.style.background = previewColor(hue, saturation).fill;
    swatch.addEventListener('click', () => {
      $('brushHue').value = hue;
      $('brushSat').value = saturation;
      updateBrush();
    });
    $('swatches').appendChild(swatch);
  });
  $('brushHue').addEventListener('input', updateBrush);
  $('brushSat').addEventListener('input', updateBrush);
  updateBrush();

  $('connectButton').onclick = () => operate('正在连接 NUT65…', connect);
  $('readButton').onclick = () => operate('正在读取当前灯效…', refreshFirmware);
  $('saveButton').onclick = () => operate('正在写入并核对参数…', saveFirmware);
  $('modeButton').onclick = () => operate('正在切换灯效模式…', switchMode);
  $('fillButton').onclick = () => operate('正在发送全部颜色…', active => paint(active, positions));
  $('clearButton').onclick = () => operate('正在清除逐键颜色…', active => paint(active, positions, true));
  $('stripFollow').onclick = () => setStrip(1);
  $('stripOff').onclick = () => setStrip(0);
  navigator.hid?.addEventListener('disconnect', ({device}) => {
    if (session?.device !== device) return;
    disconnectCount += 1;
    forgetDevice();
    render();
    announce('键盘已断开。插回 USB 后可重新连接。', true);
  });

  try {
    const response = await fetch('/definitions/v3/875423002.json');
    if (!response.ok) throw new Error('定义文件无法读取。');
    const definition = await response.json();
    const effectMenu = definition.menus[0].content[0].content.find(item => item.label === 'Effect');
    for (const [name, id] of effectMenu.options) {
      const display = ({0: '全关', 1: '常亮', 5: '呼吸', 45: '逐键模式'})[id] || name;
      effectNames.set(id, display);
      $('effect').add(new Option(display + ' · ' + id, id));
    }
    buildKeyboard(definition.layouts);
    definitionReady = true;
  } catch (error) {
    announce('无法加载 NUT65 键盘布局。' + error.message, true);
  }
  render();
}

initialize();
