export const FAN_SPEED_TABLE = {
  1: { watts: 6, rpm: 120 },
  2: { watts: 10, rpm: 175 },
  3: { watts: 16, rpm: 235 },
  4: { watts: 22, rpm: 295 },
  5: { watts: 28, rpm: 350 },
};

export const FAN_ROOM_SWEEP = {
  '10x10': '1200 mm',
  '14x12': '1200 mm',
  '18x14': '1400 mm (or dual 1200 mm)',
};

export function fanTelemetry(speed = 3, room = '14x12') {
  const s = Math.max(1, Math.min(5, Math.trunc(Number(speed) || 3)));
  const r = FAN_ROOM_SWEEP[room] ? room : '14x12';
  const spec = FAN_SPEED_TABLE[s];
  return {
    speed: s,
    room: r,
    sweep: FAN_ROOM_SWEEP[r],
    watts: spec.watts,
    rpm: spec.rpm,
    label: `Sweep: ${FAN_ROOM_SWEEP[r]} · ~${spec.watts}W · ~${spec.rpm} RPM (Typical 28W BLDC reference)`,
  };
}

export const MODULE_DEFS = {
  switch: { label: '1M Switch', size: 1 },
  socket: { label: '2M Socket', size: 2 },
  usbc: { label: '1M Bell Push', size: 1 },
  regulator: { label: '2M Regulator', size: 2 },
};

export function boardModulesUsed(slots = []) {
  return slots.reduce((sum, k) => sum + (MODULE_DEFS[k]?.size || 0), 0);
}

export function canPlaceModule(slots = [], maxModules = 6, index = 0, nextType = 'switch') {
  const nextSize = MODULE_DEFS[nextType]?.size || 1;
  const curSize = MODULE_DEFS[slots[index]]?.size || 0;
  const usedWithout = boardModulesUsed(slots) - curSize;
  return usedWithout + nextSize <= maxModules;
}

export const KELVIN_PRESETS = {
  '3000K': {
    label: '3000K Warm',
    glow: 'radial-gradient(ellipse at 50% 25%, rgba(255,210,157,.42), transparent 70%)',
    bar: '#ffd29d',
    note: 'Bedrooms & lounges · relaxed evening ambience',
    cta: 'Shop 3000K LEDs →',
  },
  '4000K': {
    label: '4000K Natural',
    glow: 'radial-gradient(ellipse at 50% 25%, rgba(255,243,220,.42), transparent 70%)',
    bar: '#fff3dc',
    note: 'Living rooms & kitchens · true colour rendering',
    cta: 'Shop 4000K LEDs →',
  },
  '6500K': {
    label: '6500K Daylight',
    glow: 'radial-gradient(ellipse at 50% 25%, rgba(238,246,255,.42), transparent 70%)',
    bar: '#eef6ff',
    note: 'Study, workspaces & utility · maximum clarity',
    cta: 'Shop 6500K LEDs →',
  },
};
