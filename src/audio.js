// Procedural Web Audio API sound effects + dynamic 5-track arcade soundtrack synthesizer.
// Zero external MP3/WAV files required: uses lookahead scheduling, oscillators, filters, and crisp drums.

const MIN_EXP_GAIN = 0.0001;
const MIN_FREQ = 20;
const MAX_FREQ = 18000;
const MAX_CONCURRENT_VOICES = 48;

function safeFinite(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function safeClamp(v, min, max, fallback = min) {
  const n = Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

function safeGain(v, max = 4.0) {
  return safeClamp(v, MIN_EXP_GAIN, max, MIN_EXP_GAIN);
}

function safeFreq(v, fallback = 440) {
  return safeClamp(v, MIN_FREQ, MAX_FREQ, fallback);
}

function safeDur(v, min = 0.02, max = 10.0) {
  return safeClamp(v, min, max, min);
}

function midiToHz(midi) {
  const m = safeClamp(Number(midi), 0, 127, 60);
  return safeFreq(440 * Math.pow(2, (m - 69) / 12));
}

// Asymmetric tube/pedal overdrive curve for gritty DS-era rock/metal electric guitar distortion
function makeDistortionCurve(drive = 46) {
  const samples = 1024;
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    const shaped = ((3 + drive) * x * 20 * deg) / (Math.PI + drive * Math.abs(x));
    const asym = shaped + 0.08 * x * x;
    curve[i] = Math.max(-1, Math.min(1, asym));
  }
  return curve;
}

// Programmatic 56-bar (896 sixteenth-note steps, 160 BPM) Free For All "Arcade Boss Battle" soundtrack.
// Five distinct evolving sections with varied A1/A2 phrasing, twin-guitar harmonies, dramatic breakdown pauses,
// crash cymbals, and snare/tom drum fills at the end of every 4th and 8th bar (100% original composition).
function buildBossFfaTrack() {
  const BARS = 56;
  const STEPS = BARS * 16; // 896
  const kick = new Array(STEPS).fill(0);
  const snare = new Array(STEPS).fill(0);
  const hat = new Array(STEPS).fill(0);
  const crash = new Array(STEPS).fill(0);
  const tom = new Array(STEPS).fill(0); // 1=high, 2=mid, 3=floor
  const bass = new Array(STEPS).fill(0);
  const guitarRiff = new Array(STEPS).fill(0); // +midi = palm-muted chug, -midi = ringing power chord
  const guitarLead = new Array(STEPS).fill(0);
  const guitarHarmony = new Array(STEPS).fill(0);
  const arp = new Array(STEPS).fill(0);

  const writeBar = (bar, arr, pat) => {
    const off = bar * 16;
    for (let i = 0; i < 16; i++) arr[off + i] = pat[i] || 0;
  };
  const setBeat = (bar, step, arr, val) => {
    arr[bar * 16 + step] = val;
  };

  // Drum fill variations (snare/tom rolls) inserted at the end of every 4th and 8th bar
  const applyDrumFill = (bar, kind = 'short') => {
    const off = bar * 16;
    if (kind === 'short') {
      snare[off + 10] = 1; snare[off + 11] = 1;
      tom[off + 12] = 1; tom[off + 13] = 2; snare[off + 14] = 2; tom[off + 15] = 3;
      kick[off + 12] = 1; kick[off + 14] = 1;
      hat[off + 12] = 0; hat[off + 13] = 0; hat[off + 14] = 0; hat[off + 15] = 0;
    } else if (kind === 'cascade') {
      snare[off + 8] = 2; snare[off + 9] = 1;
      tom[off + 10] = 1; tom[off + 11] = 1;
      tom[off + 12] = 2; tom[off + 13] = 2;
      tom[off + 14] = 3; tom[off + 15] = 3;
      kick[off + 8] = 2; kick[off + 12] = 1; kick[off + 14] = 2;
      for (let i = 8; i < 16; i++) hat[off + i] = 0;
    } else if (kind === 'crescendo') {
      for (let i = 8; i < 16; i++) {
        snare[off + i] = i >= 12 ? 2 : 1;
        kick[off + i] = i % 2 === 0 ? 2 : 1;
        hat[off + i] = 0;
      }
      tom[off + 13] = 1; tom[off + 14] = 2; tom[off + 15] = 3;
    } else if (kind === 'drop') {
      for (let i = 8; i < 16; i++) { snare[off + i] = 0; hat[off + i] = 0; kick[off + i] = 0; }
      tom[off + 8] = 2; tom[off + 10] = 3;
      snare[off + 12] = 2; kick[off + 12] = 2;
      tom[off + 14] = 3; snare[off + 15] = 2;
    } else if (kind === 'finale') {
      for (let i = 4; i < 16; i++) hat[off + i] = 0;
      kick[off + 4] = 2; snare[off + 6] = 2;
      tom[off + 8] = 1; tom[off + 9] = 1; snare[off + 10] = 2; tom[off + 11] = 1;
      tom[off + 12] = 2; tom[off + 13] = 2; tom[off + 14] = 3; tom[off + 15] = 3;
      kick[off + 8] = 1; kick[off + 10] = 1; kick[off + 12] = 2; kick[off + 14] = 2;
      crash[off + 15] = 1;
    }
  };

  // Standard rock drum groove templates
  const rockKickA = [1, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 1, 0];
  const rockKickB = [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0];
  const driveKick = [1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0];
  const doubleKick = [2, 1, 1, 0, 1, 0, 1, 1, 2, 1, 1, 0, 1, 0, 1, 1];
  const backSnare = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
  const backSnareGhost = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
  const hat8Open = [2, 0, 1, 0, 1, 0, 1, 0, 2, 0, 1, 0, 1, 0, 1, 1];
  const hat16Fast = [2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 2, 1];
  const hat16Open = [2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1];

  const octaveBassBar = (root, alt = 0) => [
    root, root, root + 12, root, root, root, root + 12, root,
    root, root, root + 12, root, alt || root + 12, 0, root + 7, root,
  ];

  // =========================================================================
  // SECTION A — Driving Main Riff (Bars 0–7, 8 bars: A1 vs A2 phrasing)
  // =========================================================================
  // A1 (Bars 0–3): Punchy distorted E-minor chug + octave bassline
  crash[0] = 1;
  const a1Riffs = [
    [40, 40, 40, 0, -43, 0, 40, 40, -45, 0, -46, 0, -45, 0, 43, 40],
    [40, 40, 40, 0, -43, 0, 40, 40, -47, 0, -45, 0, -43, 0, -42, 0],
    [-40, 40, 40, 0, -40, 40, 40, 0, -36, 36, 36, 0, -36, 36, 36, 0],
    [-38, 38, 38, 0, -38, 38, 38, 0, -47, 0, 47, 0, -47, 0, 45, 43],
  ];
  const a1Bass = [
    [40, 40, 52, 0, 43, 0, 40, 40, 45, 0, 46, 0, 45, 0, 43, 40],
    [40, 40, 52, 0, 43, 0, 40, 40, 47, 0, 45, 0, 43, 0, 42, 39],
    octaveBassBar(40, 43),
    octaveBassBar(38, 47),
  ];
  for (let i = 0; i < 4; i++) {
    writeBar(i, kick, i % 2 === 0 ? rockKickA : rockKickB);
    writeBar(i, snare, i === 1 ? backSnareGhost : backSnare);
    writeBar(i, hat, hat8Open);
    writeBar(i, guitarRiff, a1Riffs[i]);
    writeBar(i, bass, a1Bass[i]);
  }
  setBeat(2, 0, guitarLead, 76); setBeat(2, 4, guitarLead, 79); setBeat(2, 8, guitarLead, 76); setBeat(2, 12, guitarLead, 74);
  setBeat(3, 0, guitarLead, 71); setBeat(3, 4, guitarLead, 72); setBeat(3, 8, guitarLead, 74); setBeat(3, 12, guitarLead, 75);
  applyDrumFill(3, 'short');

  // A2 (Bars 4–7): Altered second phrasing (Em -> G -> C -> D -> B7) with higher octave bass & lead hooks
  crash[4 * 16] = 1;
  const a2Riffs = [
    [40, 40, 52, 0, -43, 0, 43, 40, -48, 0, 48, 0, -45, 0, 43, 40],
    [-43, 43, 43, 0, -45, 45, 0, 45, -47, 0, -48, 0, -47, 0, 45, 43],
    [-36, 36, 36, 0, -36, 36, 48, 0, -38, 38, 38, 0, -38, 38, 50, 0],
    [-47, 47, 0, 47, -47, 0, 46, 0, -45, 0, -43, 0, -47, 0, -47, 0],
  ];
  const a2Bass = [
    [40, 40, 52, 40, 43, 43, 55, 43, 48, 48, 48, 0, 45, 0, 43, 40],
    [43, 43, 55, 43, 45, 45, 57, 45, 47, 47, 48, 47, 45, 43, 42, 39],
    [36, 36, 48, 36, 36, 48, 36, 38, 38, 38, 50, 38, 38, 50, 42, 45],
    [47, 47, 59, 47, 47, 0, 46, 0, 45, 43, 42, 39, 47, 47, 45, 43],
  ];
  const a2Leads = [
    [76, 0, 79, 0, 83, 0, 79, 76, 79, 0, 76, 0, 74, 0, 71, 0],
    [79, 0, 83, 0, 81, 0, 79, 0, 78, 0, 79, 0, 83, 0, 0, 0],
    [72, 0, 76, 0, 79, 0, 76, 72, 74, 0, 78, 0, 81, 0, 78, 74],
    [71, 0, 75, 0, 78, 0, 83, 0, 82, 0, 81, 0, 79, 0, 78, 0],
  ];
  for (let i = 0; i < 4; i++) {
    const b = 4 + i;
    writeBar(b, kick, i === 2 ? driveKick : rockKickB);
    writeBar(b, snare, i % 2 === 0 ? backSnareGhost : backSnare);
    writeBar(b, hat, hat8Open);
    writeBar(b, guitarRiff, a2Riffs[i]);
    writeBar(b, bass, a2Bass[i]);
    writeBar(b, guitarLead, a2Leads[i]);
  }
  applyDrumFill(7, 'cascade');

  // =========================================================================
  // SECTION B — Rising Pre-Chorus (Bars 8–15, 8 bars)
  // Shifts harmony upward with square-wave arpeggios & faster 16th hi-hats
  // =========================================================================
  crash[8 * 16] = 1;
  const preChords = [
    { root: 36, gRoot: 48, arp: [60, 64, 67, 72] }, // C
    { root: 38, gRoot: 50, arp: [62, 66, 69, 74] }, // D
    { root: 40, gRoot: 52, arp: [64, 67, 71, 76] }, // Em
    { root: 43, gRoot: 55, arp: [67, 71, 74, 79] }, // G
    { root: 36, gRoot: 48, arp: [60, 64, 67, 72] }, // C
    { root: 39, gRoot: 51, arp: [63, 67, 70, 75] }, // Eb (tension lift!)
    { root: 41, gRoot: 53, arp: [65, 69, 72, 77] }, // F -> climb
    { root: 47, gRoot: 47, arp: [66, 71, 75, 78] }, // B7 launch into Chorus
  ];
  const preLeads = [
    [72, 0, 0, 76, 79, 0, 76, 0, 72, 0, 76, 0, 79, 0, 81, 0],
    [74, 0, 0, 78, 81, 0, 78, 0, 74, 0, 78, 0, 81, 0, 83, 0],
    [76, 0, 79, 0, 83, 0, 79, 0, 84, 0, 83, 0, 79, 0, 76, 0],
    [79, 0, 83, 0, 86, 0, 83, 0, 79, 0, 78, 0, 74, 0, 0, 0],
    [72, 0, 76, 0, 79, 0, 84, 0, 83, 0, 79, 0, 76, 0, 79, 0],
    [75, 0, 79, 0, 82, 0, 87, 0, 86, 0, 82, 0, 79, 0, 82, 0],
    [77, 0, 81, 0, 84, 0, 89, 0, 88, 0, 84, 0, 81, 0, 84, 0],
    [83, 0, 83, 0, 82, 0, 83, 0, 85, 0, 86, 0, 87, 0, 90, 0],
  ];
  for (let i = 0; i < 8; i++) {
    const b = 8 + i;
    const ch = preChords[i];
    writeBar(b, kick, i >= 4 ? driveKick : rockKickA);
    writeBar(b, snare, i >= 4 ? backSnareGhost : backSnare);
    writeBar(b, hat, i >= 4 ? hat16Open : hat16Fast);
    writeBar(b, bass, octaveBassBar(ch.root, ch.root + 7));
    writeBar(b, guitarRiff, i === 7
      ? [-ch.gRoot, 0, ch.gRoot, 0, -ch.gRoot, 0, ch.gRoot, 0, -ch.gRoot, ch.gRoot, -ch.gRoot, ch.gRoot, -ch.gRoot, 0, -ch.gRoot, 0]
      : [-ch.gRoot, ch.gRoot, ch.gRoot, 0, -ch.gRoot, ch.gRoot, ch.gRoot, 0, -ch.gRoot, ch.gRoot, ch.gRoot, 0, -ch.gRoot, 0, ch.gRoot, 0]);
    writeBar(b, guitarLead, preLeads[i]);
    const aPat = [];
    for (let s = 0; s < 16; s++) aPat.push(ch.arp[s % 4] + (s >= 8 ? 12 : 0));
    writeBar(b, arp, aPat);
  }
  applyDrumFill(11, 'short');
  applyDrumFill(15, 'crescendo');

  // =========================================================================
  // SECTION C — Anthemic Boss Chorus (Bars 16–31, 16 bars: C1 + varied C2)
  // Full drums, driving bass, soaring twin-guitar harmony lead (3rds/6ths)
  // =========================================================================
  crash[16 * 16] = 1;
  crash[20 * 16] = 1;
  crash[24 * 16] = 1;
  crash[28 * 16] = 1;
  const chorusProg = [
    { root: 40, gRoot: 52, arp: [64, 67, 71, 76] }, // Em
    { root: 36, gRoot: 48, arp: [60, 64, 67, 72] }, // C
    { root: 43, gRoot: 55, arp: [67, 71, 74, 79] }, // G
    { root: 38, gRoot: 50, arp: [62, 66, 69, 74] }, // D
    { root: 40, gRoot: 52, arp: [64, 67, 71, 76] }, // Em
    { root: 36, gRoot: 48, arp: [60, 64, 67, 72] }, // C
    { root: 38, gRoot: 50, arp: [62, 66, 69, 74] }, // D
    { root: 47, gRoot: 47, arp: [66, 71, 75, 78] }, // B7
  ];
  const c1Lead = [
    [88, 0, 0, 86, 88, 0, 83, 0, 79, 0, 83, 0, 86, 0, 83, 0],
    [84, 0, 0, 83, 84, 0, 79, 0, 76, 0, 79, 0, 84, 0, 79, 0],
    [86, 0, 0, 83, 86, 0, 91, 0, 88, 0, 86, 0, 83, 0, 79, 0],
    [86, 0, 83, 0, 81, 0, 78, 0, 81, 0, 83, 0, 86, 0, 0, 0],
    [88, 0, 86, 88, 91, 0, 88, 0, 86, 0, 83, 0, 79, 0, 83, 0],
    [84, 0, 83, 84, 88, 0, 84, 0, 79, 0, 84, 0, 83, 0, 79, 0],
    [86, 0, 88, 0, 86, 0, 81, 0, 78, 0, 81, 0, 86, 0, 88, 0],
    [87, 0, 83, 0, 87, 0, 90, 0, 91, 0, 88, 0, 87, 0, 83, 0],
  ];
  const c1Harm = [
    [83, 0, 0, 83, 83, 0, 79, 0, 76, 0, 79, 0, 83, 0, 79, 0],
    [79, 0, 0, 79, 79, 0, 76, 0, 72, 0, 76, 0, 79, 0, 76, 0],
    [83, 0, 0, 79, 83, 0, 86, 0, 83, 0, 83, 0, 79, 0, 74, 0],
    [81, 0, 78, 0, 78, 0, 74, 0, 78, 0, 78, 0, 81, 0, 0, 0],
    [83, 0, 83, 83, 86, 0, 83, 0, 83, 0, 79, 0, 76, 0, 79, 0],
    [79, 0, 79, 79, 84, 0, 79, 0, 76, 0, 79, 0, 79, 0, 76, 0],
    [81, 0, 83, 0, 81, 0, 78, 0, 74, 0, 78, 0, 81, 0, 83, 0],
    [83, 0, 78, 0, 83, 0, 87, 0, 87, 0, 83, 0, 83, 0, 78, 0],
  ];
  const c2Lead = [
    [91, 0, 88, 0, 86, 0, 88, 0, 83, 0, 86, 0, 88, 0, 83, 0],
    [88, 0, 84, 0, 83, 0, 84, 0, 79, 0, 84, 0, 88, 0, 84, 0],
    [91, 0, 90, 0, 86, 0, 83, 0, 86, 0, 88, 0, 91, 0, 0, 0],
    [90, 0, 86, 0, 83, 0, 81, 0, 86, 0, 83, 0, 81, 0, 78, 0],
    [91, 0, 0, 90, 91, 0, 88, 0, 86, 0, 83, 0, 88, 0, 86, 0],
    [88, 0, 0, 86, 88, 0, 84, 0, 83, 0, 79, 0, 84, 0, 83, 0],
    [86, 0, 88, 0, 90, 0, 88, 0, 86, 0, 81, 0, 86, 0, 90, 0],
    [91, 0, 90, 0, 88, 0, 87, 0, 83, 0, 79, 0, 78, 0, 75, 0],
  ];
  const c2Harm = [
    [86, 0, 83, 0, 83, 0, 83, 0, 79, 0, 83, 0, 83, 0, 79, 0],
    [84, 0, 79, 0, 79, 0, 79, 0, 76, 0, 79, 0, 84, 0, 79, 0],
    [86, 0, 86, 0, 83, 0, 79, 0, 83, 0, 83, 0, 86, 0, 0, 0],
    [86, 0, 81, 0, 78, 0, 78, 0, 81, 0, 78, 0, 78, 0, 74, 0],
    [86, 0, 0, 86, 86, 0, 83, 0, 83, 0, 79, 0, 83, 0, 83, 0],
    [84, 0, 0, 83, 84, 0, 79, 0, 79, 0, 76, 0, 79, 0, 79, 0],
    [81, 0, 83, 0, 86, 0, 83, 0, 81, 0, 78, 0, 81, 0, 86, 0],
    [87, 0, 86, 0, 83, 0, 83, 0, 78, 0, 76, 0, 75, 0, 71, 0],
  ];
  for (let i = 0; i < 16; i++) {
    const b = 16 + i;
    const pass2 = i >= 8;
    const idx = i % 8;
    const ch = chorusProg[idx];
    writeBar(b, kick, pass2 && idx >= 4 ? doubleKick : driveKick);
    writeBar(b, snare, idx % 2 === 1 ? backSnareGhost : backSnare);
    writeBar(b, hat, hat16Open);
    writeBar(b, bass, pass2
      ? [ch.root, ch.root, ch.root + 12, ch.root, ch.root + 7, ch.root, ch.root + 12, ch.root,
         ch.root, ch.root, ch.root + 12, ch.root, ch.root + 10, ch.root + 9, ch.root + 7, ch.root]
      : octaveBassBar(ch.root, ch.root + 7));
    writeBar(b, guitarRiff, pass2 && idx >= 4
      ? [-ch.gRoot, ch.gRoot, ch.gRoot, -ch.gRoot, ch.gRoot, ch.gRoot, -ch.gRoot, 0,
         -ch.gRoot, ch.gRoot, ch.gRoot, -ch.gRoot, ch.gRoot, 0, -ch.gRoot, 0]
      : [-ch.gRoot, 0, 0, ch.gRoot, -ch.gRoot, 0, ch.gRoot, 0,
         -ch.gRoot, 0, 0, ch.gRoot, -ch.gRoot, 0, ch.gRoot, 0]);
    writeBar(b, guitarLead, pass2 ? c2Lead[idx] : c1Lead[idx]);
    writeBar(b, guitarHarmony, pass2 ? c2Harm[idx] : c1Harm[idx]);
    const aPat = [];
    for (let s = 0; s < 16; s++) aPat.push(ch.arp[s % 4]);
    writeBar(b, arp, aPat);
  }
  applyDrumFill(19, 'short');
  applyDrumFill(23, 'cascade');
  applyDrumFill(27, 'short');
  applyDrumFill(31, 'drop');

  // =========================================================================
  // SECTION D — Heavy Breakdown (Bars 32–39, 8 bars)
  // Half-time stomping bass + low chugging guitar + dramatic silent pauses
  // =========================================================================
  crash[32 * 16] = 1;
  crash[36 * 16] = 1;
  const bdChugs = [
    [40, 40, 0, 0, 0, 0, 40, 0, 40, 0, 0, 0, 0, 0, 0, 0],
    [40, 0, 41, 0, 0, 0, 0, 0, 40, 40, 0, 0, 43, 0, 0, 0],
    [40, 40, 0, 0, 0, 0, 40, 40, -46, 0, 0, 0, 0, 0, 0, 0],
    [40, 0, 40, 0, 0, 0, 43, 0, 41, 0, 40, 0, 0, 0, 0, 0],
    [40, 40, 40, 0, 0, 0, 43, 0, -45, 0, 0, 0, 0, 0, 0, 0],
    [40, 40, 0, 40, 0, 0, 46, 0, -45, 0, 43, 0, 0, 0, 0, 0],
    [40, 40, 40, 0, 41, 41, 41, 0, 43, 43, 43, 0, 46, 0, 45, 0],
    [-47, 0, 0, 0, -47, 0, 0, 0, 47, 47, 47, 47, 47, 47, 47, 0],
  ];
  for (let i = 0; i < 8; i++) {
    const b = 32 + i;
    const gPat = bdChugs[i];
    writeBar(b, guitarRiff, gPat);
    // Stomping low bass tightly locked to the chugs (leaving dramatic silent gaps!)
    writeBar(b, bass, gPat.map((n) => (n ? Math.abs(n) - 12 : 0)));
    // Half-time kick & heavy beat-3 snare (step 8)
    writeBar(b, kick, i === 6
      ? [2, 0, 1, 0, 2, 0, 1, 0, 2, 0, 1, 0, 2, 0, 2, 0]
      : gPat.map((n, s) => (n && s !== 8 ? (s === 0 ? 2 : 1) : 0)));
    if (i < 7) {
      setBeat(b, 8, snare, 2);
      setBeat(b, 0, hat, 2);
      setBeat(b, 4, hat, 2);
      setBeat(b, 8, hat, 2);
      setBeat(b, 12, hat, i >= 4 ? 2 : 0);
    }
  }
  applyDrumFill(35, 'drop');
  applyDrumFill(39, 'crescendo');

  // =========================================================================
  // SECTION E — Shredding Synth-Guitar Solo (Bars 40–55, 16 bars)
  // Fast melodic solo climbing across octaves + twin-guitar climax + finale fill
  // =========================================================================
  crash[40 * 16] = 1;
  crash[44 * 16] = 1;
  crash[48 * 16] = 1;
  crash[52 * 16] = 1;
  const soloProg = [
    { root: 40, gRoot: 52, arp: [64, 67, 71, 76] }, // Em
    { root: 36, gRoot: 48, arp: [60, 64, 67, 72] }, // C
    { root: 38, gRoot: 50, arp: [62, 66, 69, 74] }, // D
    { root: 47, gRoot: 47, arp: [66, 71, 75, 78] }, // B7
    { root: 36, gRoot: 48, arp: [60, 64, 67, 72] }, // C
    { root: 38, gRoot: 50, arp: [62, 66, 69, 74] }, // D
    { root: 40, gRoot: 52, arp: [64, 67, 71, 76] }, // Em
    { root: 43, gRoot: 55, arp: [67, 71, 74, 79] }, // G
  ];
  const e1Solo = [
    [76, 79, 83, 79, 76, 79, 83, 86, 83, 79, 76, 79, 83, 86, 88, 0],
    [84, 79, 76, 79, 84, 83, 79, 76, 84, 79, 83, 84, 88, 0, 84, 0],
    [86, 81, 78, 81, 86, 83, 81, 78, 86, 81, 83, 86, 90, 0, 86, 0],
    [87, 83, 78, 83, 87, 88, 87, 83, 90, 0, 87, 0, 83, 0, 78, 0],
    [84, 83, 79, 76, 79, 83, 84, 88, 84, 83, 84, 88, 91, 0, 88, 0],
    [86, 83, 81, 78, 81, 83, 86, 90, 86, 83, 86, 90, 93, 0, 90, 0],
    [88, 86, 83, 79, 83, 86, 88, 91, 95, 0, 91, 0, 88, 0, 83, 0],
    [91, 88, 86, 83, 86, 88, 91, 95, 93, 0, 91, 0, 86, 0, 83, 0],
  ];
  const e2Solo = [
    [91, 88, 86, 88, 91, 95, 91, 88, 86, 88, 91, 88, 86, 83, 86, 88],
    [96, 91, 88, 84, 88, 91, 96, 95, 91, 88, 84, 88, 91, 88, 84, 0],
    [93, 90, 86, 81, 86, 90, 93, 95, 93, 90, 86, 81, 86, 90, 93, 0],
    [95, 90, 87, 83, 87, 90, 95, 90, 99, 0, 95, 0, 90, 0, 87, 0],
    [96, 95, 91, 88, 91, 95, 96, 91, 95, 91, 88, 84, 88, 91, 95, 0],
    [98, 95, 93, 90, 93, 95, 98, 93, 95, 93, 90, 86, 90, 93, 98, 0],
    [100, 95, 91, 88, 91, 95, 100, 0, 99, 95, 91, 88, 91, 95, 99, 0],
    [100, 0, 98, 0, 95, 0, 93, 0, 91, 90, 88, 86, 83, 81, 79, 75],
  ];
  const e2Harm = [
    [88, 83, 83, 83, 88, 91, 88, 83, 83, 83, 88, 83, 83, 79, 83, 83],
    [91, 88, 84, 79, 84, 88, 91, 91, 88, 84, 79, 84, 88, 84, 79, 0],
    [90, 86, 81, 78, 81, 86, 90, 90, 90, 86, 81, 78, 81, 86, 90, 0],
    [90, 87, 83, 78, 83, 87, 90, 87, 95, 0, 90, 0, 87, 0, 83, 0],
    [91, 91, 88, 84, 88, 91, 91, 88, 91, 88, 84, 79, 84, 88, 91, 0],
    [93, 90, 90, 86, 90, 90, 93, 90, 90, 90, 86, 81, 86, 90, 93, 0],
    [95, 91, 88, 83, 88, 91, 95, 0, 95, 91, 88, 83, 88, 91, 95, 0],
    [95, 0, 93, 0, 91, 0, 90, 0, 88, 86, 83, 81, 79, 78, 75, 71],
  ];
  for (let i = 0; i < 16; i++) {
    const b = 40 + i;
    const pass2 = i >= 8;
    const idx = i % 8;
    const ch = soloProg[idx];
    writeBar(b, kick, pass2 ? doubleKick : driveKick);
    writeBar(b, snare, idx % 2 === 0 ? backSnare : backSnareGhost);
    writeBar(b, hat, hat16Open);
    writeBar(b, bass, octaveBassBar(ch.root, ch.root + 7));
    writeBar(b, guitarRiff, [-ch.gRoot, ch.gRoot, ch.gRoot, 0, -ch.gRoot, ch.gRoot, ch.gRoot, 0,
                             -ch.gRoot, ch.gRoot, ch.gRoot, 0, -ch.gRoot, 0, ch.gRoot, 0]);
    writeBar(b, guitarLead, pass2 ? e2Solo[idx] : e1Solo[idx]);
    if (pass2) writeBar(b, guitarHarmony, e2Harm[idx]);
    const aPat = [];
    for (let s = 0; s < 16; s++) aPat.push(ch.arp[s % 4] + (s % 8 >= 4 ? 12 : 0));
    writeBar(b, arp, aPat);
  }
  applyDrumFill(43, 'short');
  applyDrumFill(47, 'cascade');
  applyDrumFill(51, 'short');
  applyDrumFill(55, 'finale');

  return {
    id: 'boss_ffa',
    label: 'Arcade Boss Battle',
    bpm: 160,
    bars: BARS,
    steps: STEPS,
    sections: [
      { id: 'A', name: 'Driving Main Riff', startBar: 0, bars: 8 },
      { id: 'B', name: 'Rising Pre-Chorus', startBar: 8, bars: 8 },
      { id: 'C', name: 'Anthemic Boss Chorus', startBar: 16, bars: 16 },
      { id: 'D', name: 'Heavy Breakdown', startBar: 32, bars: 8 },
      { id: 'E', name: 'Shredding Synth-Guitar Solo', startBar: 40, bars: 16 },
    ],
    kick,
    snare,
    hat,
    crash,
    tom,
    bass,
    guitarRiff,
    guitarLead,
    guitarHarmony,
    arp,
    bassWave: 'sawtooth',
    bassCutoff: 780,
    bassResonance: 2.2,
    arpWave: 'square',
    arpVol: 0.062,
  };
}

// 4-bar (64 sixteenth-note steps) procedural compositions + 56-bar Free For All boss track:
// - garage: chill, bouncy funky arcade synth groove (Fmaj7 - Dm9 - Gm7 - C9)
// - sunny:  bright, high-energy kart-racer melody + fast arpeggios (C - G - Am - F/G)
// - neon:   driving retro-futuristic synthwave / cyberpunk with pulsing sawtooth bass (Am - F - C - G)
// - space:  atmospheric cosmic electro with shimmering pads + space-race lead (Dm9 - Bbmaj7 - C6 - Am7)
export const MUSIC_TRACKS = {
  garage: {
    id: 'garage',
    label: 'Garage Funk',
    bpm: 112,
    steps: 64,
    kick: [
      1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0,
      1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0,
      1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0,
      1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 0,
    ],
    snare: [
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0,
    ],
    hat: [
      1, 0, 1, 1, 1, 0, 2, 0, 1, 0, 1, 1, 1, 0, 2, 0,
      1, 0, 1, 1, 1, 0, 2, 0, 1, 0, 1, 0, 1, 1, 2, 0,
      1, 0, 1, 1, 1, 0, 2, 0, 1, 0, 1, 1, 1, 0, 2, 0,
      1, 0, 1, 1, 1, 0, 2, 0, 1, 1, 1, 0, 1, 0, 2, 1,
    ],
    bass: [
      // Bar 1: F2 funky groove
      41, 0, 53, 0, 0, 41, 45, 0, 48, 0, 0, 45, 41, 0, 43, 0,
      // Bar 2: D2
      38, 0, 50, 0, 0, 38, 41, 0, 45, 0, 50, 0, 45, 0, 41, 0,
      // Bar 3: G2
      43, 0, 55, 0, 0, 43, 46, 0, 50, 0, 0, 46, 43, 0, 45, 0,
      // Bar 4: C2 turnaround
      36, 0, 48, 0, 0, 36, 40, 0, 43, 0, 46, 0, 48, 0, 43, 40,
    ],
    lead: [
      69, 0, 0, 72, 0, 0, 74, 0, 72, 0, 69, 0, 65, 0, 0, 0,
      69, 0, 72, 0, 76, 0, 74, 0, 72, 0, 69, 0, 62, 0, 0, 0,
      70, 0, 0, 74, 0, 0, 77, 0, 74, 0, 70, 0, 67, 0, 69, 0,
      72, 0, 74, 0, 76, 0, 72, 0, 69, 0, 67, 0, 65, 0, 0, 0,
    ],
    chords: {
      0: [65, 69, 72, 76],
      6: [65, 69, 72, 76],
      16: [62, 65, 69, 72],
      22: [62, 65, 69, 72],
      32: [67, 70, 74, 77],
      38: [67, 70, 74, 77],
      48: [60, 64, 67, 70],
      54: [60, 64, 67, 70],
    },
    bassWave: 'triangle',
    bassCutoff: 560,
    leadWave: 'triangle',
    leadCutoff: 2400,
    padWave: 'sine',
    padVol: 0.085,
  },

  sunny: {
    id: 'sunny',
    label: 'Sunny Stadium',
    bpm: 138,
    steps: 64,
    kick: [
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0,
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0,
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0,
      1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 0, 0,
    ],
    snare: [
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0,
      0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1,
    ],
    hat: [
      1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1,
      1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1,
      1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1,
      1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 2, 1, 2, 1,
    ],
    bass: [
      // Bar 1: C major octave pump
      48, 0, 60, 0, 48, 0, 60, 0, 48, 0, 60, 0, 52, 0, 55, 0,
      // Bar 2: G major
      43, 0, 55, 0, 43, 0, 55, 0, 43, 0, 55, 0, 47, 0, 50, 0,
      // Bar 3: A minor
      45, 0, 57, 0, 45, 0, 57, 0, 45, 0, 57, 0, 48, 0, 52, 0,
      // Bar 4: F -> G climb
      41, 0, 53, 0, 41, 0, 53, 0, 43, 0, 55, 0, 47, 0, 50, 55,
    ],
    arp: [
      // Fast upbeat 16th kart-racer arpeggios
      60, 64, 67, 72, 67, 64, 60, 64, 67, 72, 76, 72, 67, 64, 67, 72,
      59, 62, 67, 71, 67, 62, 59, 62, 67, 71, 74, 71, 67, 62, 67, 71,
      60, 64, 69, 72, 69, 64, 60, 64, 69, 72, 76, 72, 69, 64, 69, 72,
      60, 65, 69, 72, 69, 65, 60, 65, 62, 67, 71, 74, 71, 67, 71, 74,
    ],
    lead: [
      76, 0, 79, 0, 84, 0, 79, 0, 76, 0, 74, 76, 79, 0, 0, 0,
      74, 0, 79, 0, 83, 0, 79, 0, 74, 0, 71, 74, 79, 0, 0, 0,
      76, 0, 81, 0, 84, 0, 81, 0, 79, 0, 76, 0, 72, 0, 76, 0,
      77, 0, 81, 0, 79, 0, 83, 0, 86, 0, 83, 0, 79, 0, 76, 0,
    ],
    bassWave: 'sawtooth',
    bassCutoff: 760,
    leadWave: 'square',
    leadCutoff: 2800,
    arpWave: 'triangle',
    arpVol: 0.11,
  },

  neon: {
    id: 'neon',
    label: 'Neon Rooftop',
    bpm: 126,
    steps: 64,
    kick: [
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0,
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
      1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0,
    ],
    snare: [
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 0,
    ],
    hat: [
      0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 1,
      0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 1, 2, 1,
      0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 1,
      0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 1, 1, 2, 1,
    ],
    // Relentless 16th-note driving retro synthwave pulsing sawtooth bassline (Am - F - C - G)
    bass: [
      45, 45, 57, 45, 45, 45, 57, 45, 45, 45, 57, 45, 45, 57, 48, 47,
      41, 41, 53, 41, 41, 41, 53, 41, 41, 41, 53, 41, 41, 53, 45, 43,
      48, 48, 60, 48, 48, 48, 60, 48, 48, 48, 60, 48, 48, 60, 50, 48,
      43, 43, 55, 43, 43, 43, 55, 43, 43, 43, 55, 43, 47, 43, 45, 43,
    ],
    lead: [
      69, 0, 0, 72, 0, 0, 76, 0, 79, 0, 76, 0, 72, 0, 74, 0,
      76, 0, 0, 72, 0, 0, 69, 0, 65, 0, 69, 0, 72, 0, 0, 0,
      72, 0, 0, 76, 0, 0, 79, 0, 84, 0, 79, 0, 76, 0, 74, 0,
      79, 0, 76, 0, 74, 0, 71, 0, 74, 0, 71, 0, 67, 0, 0, 0,
    ],
    chords: {
      0: [57, 60, 64, 69],
      16: [53, 57, 60, 65],
      32: [60, 64, 67, 72],
      48: [55, 59, 62, 67],
    },
    bassWave: 'sawtooth',
    bassCutoff: 640,
    bassResonance: 4.2,
    leadWave: 'sawtooth',
    leadCutoff: 2500,
    leadDetune: 7,
    padWave: 'sawtooth',
    padCutoff: 950,
    padVol: 0.065,
    padDurSteps: 15,
  },

  space: {
    id: 'space',
    label: 'Outer Space',
    bpm: 132,
    steps: 64,
    kick: [
      1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0,
      1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0,
      1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0,
      1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0,
    ],
    snare: [
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0,
      0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0,
    ],
    hat: [
      1, 0, 1, 0, 2, 0, 1, 1, 1, 0, 1, 0, 2, 0, 1, 0,
      1, 0, 1, 0, 2, 0, 1, 1, 1, 0, 1, 1, 2, 0, 1, 1,
      1, 0, 1, 0, 2, 0, 1, 1, 1, 0, 1, 0, 2, 0, 1, 0,
      1, 0, 1, 0, 2, 0, 1, 1, 1, 1, 1, 0, 2, 1, 1, 1,
    ],
    // Cosmic electro bassline (Dm - Bb - C - Am)
    bass: [
      38, 0, 50, 38, 0, 38, 50, 0, 38, 0, 50, 0, 41, 0, 45, 0,
      46, 0, 58, 46, 0, 46, 58, 0, 46, 0, 58, 0, 50, 0, 53, 0,
      48, 0, 60, 48, 0, 48, 60, 0, 48, 0, 60, 0, 52, 0, 55, 0,
      45, 0, 57, 45, 0, 45, 57, 0, 45, 0, 52, 0, 48, 0, 43, 0,
    ],
    // Shimmering high cosmic crystal arpeggio
    arp: [
      74, 0, 81, 0, 77, 81, 86, 0, 81, 0, 77, 0, 74, 81, 86, 0,
      70, 0, 77, 0, 74, 77, 82, 0, 77, 0, 74, 0, 70, 77, 82, 0,
      72, 0, 79, 0, 76, 79, 84, 0, 79, 0, 76, 0, 72, 79, 84, 0,
      69, 0, 76, 0, 72, 76, 81, 0, 76, 0, 72, 0, 79, 76, 72, 0,
    ],
    // Energetic space-race lead
    lead: [
      74, 0, 77, 0, 81, 0, 0, 79, 81, 0, 86, 0, 84, 0, 81, 0,
      77, 0, 74, 0, 77, 0, 82, 0, 81, 0, 77, 0, 74, 0, 0, 0,
      76, 0, 79, 0, 84, 0, 0, 81, 84, 0, 88, 0, 86, 0, 84, 0,
      81, 0, 79, 0, 76, 0, 79, 0, 81, 0, 76, 0, 74, 0, 0, 0,
    ],
    // Shimmering space synth pads
    chords: {
      0: [62, 65, 69, 76],
      16: [58, 62, 65, 69],
      32: [60, 64, 67, 72],
      48: [57, 60, 64, 69],
    },
    bassWave: 'square',
    bassCutoff: 520,
    bassResonance: 2.5,
    leadWave: 'triangle',
    leadCutoff: 3200,
    leadDetune: 5,
    arpWave: 'sine',
    arpVol: 0.095,
    padWave: 'triangle',
    padCutoff: 1450,
    padVol: 0.08,
    padDurSteps: 16,
  },

  // Free For All exclusive: 56-bar (896-step, 160 BPM) evolving Arcade Boss Battle soundtrack
  boss_ffa: buildBossFfaTrack(),
};

export const HURRY_TEMPO_MULT = 1.12;

export class SoundEngine {
  constructor(initialMuted = false, initialSfxVolume = 1.0, initialMusicVolume = 0.75) {
    this.muted = Boolean(initialMuted);
    this.volume = safeClamp(Number(initialSfxVolume), 0, 1, 1.0);
    this.musicVolume = safeClamp(Number(initialMusicVolume), 0, 1, 0.75);
    this.ctx = null;
    this.masterMuteGain = null;
    this.masterGain = null; // SFX bus (kept as this.masterGain for backward compatibility)
    this.musicGain = null;
    this.musicFilter = null;
    this.guitarPreGain = null;
    this.guitarDistortion = null;
    this.compressor = null;
    this.noiseBuffer = null;

    // Continuous engine + drift nodes
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.screechSource = null;
    this.screechFilter = null;
    this.screechGain = null;
    this.unlocked = false;

    // Procedural soundtrack sequencer state
    this.currentTrackId = 'garage';
    this.musicHurry = false;
    this.musicDuck = 1.0;
    this.tabHidden = false;
    this.musicStep = 0;
    this.nextNoteTime = 0;
    this.schedulerTimer = null;

    // Voice lifecycle tracking to prevent browser voice-limit leaks
    this.activeVoices = 0;
    this.totalVoicesCreated = 0;
    this.totalVoicesCleaned = 0;

    // iOS/iPadOS Safari unlock state (plays 1-sample silent buffer & requests 'playback' audio session)
    this.silentUnlockPlayed = false;
    this.silentUnlockCount = 0;
    this._enablePlaybackAudioSession();
  }

  _enablePlaybackAudioSession() {
    if (typeof navigator !== 'undefined' && 'audioSession' in navigator) {
      try {
        navigator.audioSession.type = 'playback';
      } catch {
        // Ignore on browsers where audioSession is read-only or restricted
      }
    }
  }

  _playSilentUnlockBuffer() {
    if (!this.ctx || this.ctx.state === 'closed') return false;
    try {
      const buf = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.onended = () => {
        src.onended = null;
        try { src.disconnect(); } catch { /* ignore */ }
      };
      src.start(0);
      this.silentUnlockPlayed = true;
      this.silentUnlockCount += 1;
      return true;
    } catch {
      return false;
    }
  }

  _isContextInactive() {
    if (!this.ctx) return true;
    const st = this.ctx.state;
    return st === 'suspended' || st === 'interrupted';
  }

  resumeIfNeeded() {
    this._enablePlaybackAudioSession();
    if (!this.ctx) return;
    if (this.tabHidden) return;
    const wasInactive = this._isContextInactive();
    if (wasInactive) {
      this.ctx.resume().catch(() => {});
      this._playSilentUnlockBuffer();
    } else if (!this.silentUnlockPlayed) {
      this._playSilentUnlockBuffer();
    }
    const now = safeFinite(this.ctx.currentTime, 0);
    if (!Number.isFinite(this.nextNoteTime) || this.nextNoteTime < now - 0.1 || this.nextNoteTime > now + 0.5) {
      this.nextNoteTime = now + 0.05;
    }
    this._ensureSequencerState();
  }

  unlock() {
    this._enablePlaybackAudioSession();
    if (this.unlocked && this.ctx && this.ctx.state !== 'closed') {
      this.resumeIfNeeded();
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      // Synchronously resume and play 1-sample silent buffer inside the user gesture to wake iPadOS Safari hardware audio
      this.ctx.resume().catch(() => {});
      this._playSilentUnlockBuffer();
      const now = safeFinite(this.ctx.currentTime, 0);

      // Clean broadcast-style DynamicsCompressorNode master limiter so heavy distorted guitar
      // + explosions never clip or lock out the output bus
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -10;
      this.compressor.knee.value = 8;
      this.compressor.ratio.value = 12;
      this.compressor.attack.value = 0.003;
      this.compressor.release.value = 0.12;
      this.compressor.connect(this.ctx.destination);

      this.masterMuteGain = this.ctx.createGain();
      this.masterMuteGain.gain.value = this.muted ? 0 : 1;
      this.masterMuteGain.connect(this.compressor);

      // SFX Bus (Engine, Drift, Weapons, UI, Explosions)
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = safeClamp(0.42 * this.volume, 0, 1, 0.42);
      this.masterGain.connect(this.masterMuteGain);

      // Music Bus (Balanced under SFX so hits, boosts & engine always pop clearly)
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 6800;

      this.musicGain = this.ctx.createGain();
      const initMusicGain = this.tabHidden || this.muted ? 0 : safeClamp(0.25 * this.musicVolume * this.musicDuck, 0, 1, 0);
      this.musicGain.gain.value = initMusicGain;
      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.masterMuteGain);

      // Shared Overdriven Electric Guitar Amp + Cabinet Bus (WaveShaperNode -> HPF -> Mid-Bite EQ -> Cabinet LPF)
      this.guitarPreGain = this.ctx.createGain();
      this.guitarPreGain.gain.setValueAtTime(2.1, now);

      this.guitarDistortion = this.ctx.createWaveShaper();
      this.guitarDistortion.curve = makeDistortionCurve(48);
      this.guitarDistortion.oversample = '2x';

      const guitarCabHp = this.ctx.createBiquadFilter();
      guitarCabHp.type = 'highpass';
      guitarCabHp.frequency.setValueAtTime(185, now);

      const guitarCabBand = this.ctx.createBiquadFilter();
      guitarCabBand.type = 'peaking';
      guitarCabBand.frequency.setValueAtTime(1480, now);
      guitarCabBand.Q.setValueAtTime(1.15, now);
      guitarCabBand.gain.setValueAtTime(5.0, now);

      const guitarCabLp = this.ctx.createBiquadFilter();
      guitarCabLp.type = 'lowpass';
      guitarCabLp.frequency.setValueAtTime(3450, now);
      guitarCabLp.Q.setValueAtTime(1.35, now);

      const guitarOutGain = this.ctx.createGain();
      guitarOutGain.gain.setValueAtTime(0.44, now);

      this.guitarPreGain.connect(this.guitarDistortion);
      this.guitarDistortion.connect(guitarCabHp);
      guitarCabHp.connect(guitarCabBand);
      guitarCabBand.connect(guitarCabLp);
      guitarCabLp.connect(guitarOutGain);
      guitarOutGain.connect(this.musicFilter);

      // Reusable 1.5s white noise buffer
      const length = Math.max(1024, Math.floor(safeFinite(this.ctx.sampleRate, 44100) * 1.5));
      this.noiseBuffer = this.ctx.createBuffer(1, length, safeFinite(this.ctx.sampleRate, 44100));
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Engine hum (two detuned oscillators through lowpass filter)
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(280, now);
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.setValueAtTime(0, now);

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.setValueAtTime(60, now);

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.setValueAtTime(120, now);

      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.45, now);

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(osc2Gain);
      osc2Gain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start(now);
      this.engineOsc2.start(now);

      // Drift tire screech (bandpass filtered looping noise)
      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.setValueAtTime(1500, now);
      this.screechFilter.Q.setValueAtTime(3.2, now);

      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.setValueAtTime(0, now);

      this.screechSource = this.ctx.createBufferSource();
      this.screechSource.buffer = this.noiseBuffer;
      this.screechSource.loop = true;
      this.screechSource.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      this.screechSource.start(now);

      // Auto-recover AudioContext on state transitions (iOS/Safari 'interrupted', tab wakeup, audio route changes)
      this.ctx.onstatechange = () => {
        if (!this.ctx) return;
        const st = this.ctx.state;
        if (st === 'running') {
          if (!this.tabHidden) {
            this.nextNoteTime = safeFinite(this.ctx.currentTime, 0) + 0.05;
            this._syncBusGains(0.03);
            this._ensureSequencerState();
          }
        } else if ((st === 'suspended' || st === 'interrupted') && !this.tabHidden) {
          this.ctx.resume().catch(() => {});
        }
      };

      this.unlocked = true;
      this.nextNoteTime = now + 0.05;
      if (this._isContextInactive() && !this.tabHidden) {
        this.ctx.resume().catch(() => {});
      }
      this._ensureSequencerState();
    } catch {
      // Audio unavailable
    }
  }

  _syncBusGains(tc = 0.04) {
    if (!this.ctx) return;
    const now = safeFinite(this.ctx.currentTime, 0);
    const safeTc = safeClamp(tc, 0.005, 0.5, 0.04);

    if (this.masterMuteGain) {
      this.masterMuteGain.gain.cancelScheduledValues(now);
      this.masterMuteGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, safeTc);
    }
    if (this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(safeClamp(0.42 * this.volume, 0, 1, 0), now, safeTc);
    }
    if (this.musicGain) {
      const target = this.tabHidden || this.muted ? 0 : safeClamp(0.25 * this.musicVolume * this.musicDuck, 0, 1, 0);
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(target, now, safeTc);
    }
  }

  _updateMusicGain(tc = 0.04) {
    if (!this.musicGain || !this.ctx) return;
    const now = safeFinite(this.ctx.currentTime, 0);
    const safeTc = safeClamp(tc, 0.005, 0.5, 0.04);
    const target = this.tabHidden || this.muted ? 0 : safeClamp(0.25 * this.musicVolume * this.musicDuck, 0, 1, 0);
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setTargetAtTime(target, now, safeTc);
  }

  setMuted(muted) {
    const nextMuted = Boolean(muted);
    const wasMuted = this.muted;
    this.muted = nextMuted;

    if (!this.muted) {
      if (!this.unlocked) {
        this.unlock();
      } else {
        this.resumeIfNeeded();
      }
    }

    this._syncBusGains(0.03);

    if (this.muted) {
      this._stopSequencer();
      if (this.engineGain && this.ctx) {
        const now = safeFinite(this.ctx.currentTime, 0);
        this.engineGain.gain.cancelScheduledValues(now);
        this.engineGain.gain.setTargetAtTime(0, now, 0.02);
        this.screechGain?.gain.cancelScheduledValues(now);
        this.screechGain?.gain.setTargetAtTime(0, now, 0.02);
      }
    } else if (wasMuted || !this.schedulerTimer) {
      // Safe reset on unmute: restart cleanly with fresh clock and zero duplicate loops
      this._restartSequencer();
    } else {
      this._ensureSequencerState();
    }
  }

  setVolume(vol) {
    const parsed = Number(vol);
    this.volume = safeClamp(parsed, 0, 1, this.volume);
    if (this.masterGain && this.ctx) {
      const now = safeFinite(this.ctx.currentTime, 0);
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(safeClamp(0.42 * this.volume, 0, 1, 0), now, 0.03);
    }
  }

  setMusicVolume(vol) {
    const parsed = Number(vol);
    this.musicVolume = safeClamp(parsed, 0, 1, this.musicVolume);
    if (this.musicVolume > 0.001 && !this.muted && !this.tabHidden && this.unlocked) {
      this.resumeIfNeeded();
    }
    this._updateMusicGain(0.04);
    this._ensureSequencerState();
  }

  setMusicDuck(factor = 1.0) {
    const next = safeClamp(Number(factor), 0.25, 1, 1);
    if (Math.abs(next - this.musicDuck) < 0.01) return;
    this.musicDuck = next;
    this._updateMusicGain(0.08);
  }

  getEffectiveBpm() {
    const track = MUSIC_TRACKS[this.currentTrackId] || MUSIC_TRACKS.garage;
    return Number((track.bpm * (this.musicHurry ? HURRY_TEMPO_MULT : 1.0)).toFixed(2));
  }

  setMusicTrack(trackId, forceRestart = false) {
    const next = MUSIC_TRACKS[trackId] ? trackId : 'garage';
    const trackChanged = this.currentTrackId !== next;
    if (!trackChanged && !forceRestart) {
      // Even when staying on the same track, ensure the sequencer hasn't stalled
      this._ensureSequencerState();
      return;
    }
    this.currentTrackId = next;
    this.musicStep = 0;
    if (this.ctx) {
      const now = safeFinite(this.ctx.currentTime, 0);
      this.nextNoteTime = now + 0.05;
      // Subtle quick dip for crisp musical transition between tracks
      if (this.musicGain && !this.muted && !this.tabHidden && this.musicVolume > 0.001) {
        const target = safeClamp(0.25 * this.musicVolume * this.musicDuck, MIN_EXP_GAIN, 1, 0.15);
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setTargetAtTime(0.02, now, 0.025);
        this.musicGain.gain.setTargetAtTime(target, now + 0.07, 0.06);
      }
    }
    if (forceRestart) {
      this._restartSequencer();
    } else {
      this._ensureSequencerState();
    }
  }

  ensureTrackPlaying(forceRestart = false) {
    if (!this.unlocked) return;
    if (!this.muted && !this.tabHidden) {
      this.resumeIfNeeded();
    }
    if (forceRestart) {
      this.musicStep = 0;
      this._restartSequencer();
    } else {
      this._ensureSequencerState();
    }
  }

  setMusicTempoBoost(hurryUp) {
    this.musicHurry = Boolean(hurryUp);
  }

  setTabHidden(hidden) {
    this.tabHidden = Boolean(hidden);
    if (this.tabHidden) {
      this._stopSequencer();
      if (this.ctx) {
        const now = safeFinite(this.ctx.currentTime, 0);
        if (this.engineGain) {
          this.engineGain.gain.cancelScheduledValues(now);
          this.engineGain.gain.setTargetAtTime(0, now, 0.02);
        }
        if (this.screechGain) {
          this.screechGain.gain.cancelScheduledValues(now);
          this.screechGain.gain.setTargetAtTime(0, now, 0.02);
        }
        if (this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }
    } else {
      this._enablePlaybackAudioSession();
      if (this.ctx) {
        if (this._isContextInactive()) {
          this.ctx.resume().catch(() => {});
        }
        this.nextNoteTime = safeFinite(this.ctx.currentTime, 0) + 0.05;
      }
      this._syncBusGains(0.05);
      this._restartSequencer();
    }
  }

  _shouldRunSequencer() {
    return Boolean(this.unlocked && this.ctx && this.ctx.state !== 'closed' && !this.tabHidden && !this.muted && this.musicVolume > 0.001);
  }

  _ensureSequencerState() {
    if (this._shouldRunSequencer()) {
      if (!this.schedulerTimer) {
        this.nextNoteTime = safeFinite(this.ctx.currentTime, 0) + 0.05;
        this.schedulerTimer = setInterval(() => this._scheduleLoop(), 40);
      }
    } else {
      this._stopSequencer();
    }
  }

  _restartSequencer() {
    this._stopSequencer();
    if (this._shouldRunSequencer()) {
      this.nextNoteTime = safeFinite(this.ctx.currentTime, 0) + 0.05;
      this.schedulerTimer = setInterval(() => this._scheduleLoop(), 40);
    }
  }

  _stopSequencer() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  _trackAndClean(sources, extraNodes = []) {
    const srcList = Array.isArray(sources) ? sources : [sources];
    let remaining = srcList.length;
    this.activeVoices += 1;
    this.totalVoicesCreated += 1;
    let voiceDone = false;

    const finishVoice = () => {
      if (voiceDone) return;
      voiceDone = true;
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      this.totalVoicesCleaned += 1;
      for (const n of extraNodes) {
        try { n?.disconnect(); } catch { /* ignore already disconnected */ }
      }
    };

    for (const src of srcList) {
      if (!src) {
        remaining -= 1;
        if (remaining <= 0) finishVoice();
        continue;
      }
      src.onended = () => {
        src.onended = null;
        try { src.disconnect(); } catch { /* ignore */ }
        remaining -= 1;
        if (remaining <= 0) finishVoice();
      };
    }
  }

  _scheduleLoop() {
    if (!this._shouldRunSequencer() || !this.ctx) return;
    if (this.ctx.state !== 'running') {
      // Keep nextNoteTime fresh while suspended/interrupted so wakeup never burst-fires
      this.nextNoteTime = safeFinite(this.ctx.currentTime, 0) + 0.05;
      return;
    }

    const now = safeFinite(this.ctx.currentTime, 0);
    // Guard against long frame stalls, clock jumps, or tab wakeups so queued notes never burst
    if (!Number.isFinite(this.nextNoteTime) || this.nextNoteTime < now - 0.12 || this.nextNoteTime > now + 0.5) {
      this.nextNoteTime = now + 0.05;
    }
    const lookahead = 0.14;
    const track = MUSIC_TRACKS[this.currentTrackId] || MUSIC_TRACKS.garage;
    const bpm = safeClamp(track.bpm * (this.musicHurry ? HURRY_TEMPO_MULT : 1.0), 40, 260, 120);
    const stepDur = 60 / bpm / 4; // 16th-note duration

    let stepsScheduled = 0;
    while (this.nextNoteTime < now + lookahead && stepsScheduled < 6) {
      try {
        this._scheduleStep(track, this.musicStep, this.nextNoteTime, stepDur);
      } catch {
        // Never allow a single step scheduling anomaly to break the sequencer loop
      }
      this.nextNoteTime += stepDur;
      this.musicStep = (this.musicStep + 1) % track.steps;
      stepsScheduled += 1;
    }
  }

  _scheduleStep(track, step, time, stepDur) {
    // 1. Drums: tight synthesized Kick, Snare, Hi-Hat, Toms & Crash Cymbal
    if (track.kick && track.kick[step]) {
      const accent = track.kick[step] === 2 ? 0.48 : (track.id === 'garage' ? 0.34 : 0.41);
      this._mKick(time, accent);
    }
    if (track.snare && track.snare[step]) {
      const accent = track.snare[step] === 2 ? 0.25 : (track.id === 'neon' ? 0.24 : 0.2);
      this._mSnare(time, accent, track.id === 'neon');
    }
    if (track.hat && track.hat[step]) {
      const open = track.hat[step] === 2;
      this._mHat(time, open, open ? 0.085 : 0.055);
    }
    if (track.tom && track.tom[step]) {
      this._mTom(time, track.tom[step], 0.26);
    }
    if (track.crash && track.crash[step]) {
      this._mCrash(time, 0.14);
    }

    // 2. Bassline
    if (track.bass && track.bass[step]) {
      const hz = midiToHz(track.bass[step]);
      const dur = track.id === 'neon' ? stepDur * 0.88 : stepDur * 1.45;
      this._mSynth(hz, time, dur, {
        wave: track.bassWave || 'triangle',
        vol: track.id === 'neon' ? 0.26 : 0.28,
        cutoff: track.bassCutoff || 620,
        cutoffPeak: (track.bassCutoff || 620) * (track.id === 'neon' ? 2.4 : 1.55),
        q: track.bassResonance || 1.4,
      });
    }

    // 3. Fast Arpeggio layer (Sunny Stadium, Outer Space, Boss Pre-Chorus/Chorus/Solo)
    if (track.arp && track.arp[step]) {
      const hz = midiToHz(track.arp[step]);
      this._mSynth(hz, time, stepDur * 0.85, {
        wave: track.arpWave || 'triangle',
        vol: track.arpVol || 0.1,
        cutoff: 3600,
      });
    }

    // 4. Shimmering / Funky Chord Pads
    if (track.chords && track.chords[step]) {
      const chord = track.chords[step];
      const dur = stepDur * (track.padDurSteps || 4.5);
      for (const note of chord) {
        this._mPad(midiToHz(note), time, dur, {
          wave: track.padWave || 'sine',
          vol: (track.padVol || 0.075) / Math.sqrt(Math.max(1, chord.length)),
          cutoff: track.padCutoff || 1600,
        });
      }
    }

    // 5. Arcade Lead Melody
    if (track.lead && track.lead[step]) {
      const hz = midiToHz(track.lead[step]);
      const dur = stepDur * 1.75;
      this._mSynth(hz, time, dur, {
        wave: track.leadWave || 'triangle',
        vol: track.id === 'garage' ? 0.14 : 0.16,
        cutoff: track.leadCutoff || 2600,
        detune: track.leadDetune || 0,
      });
    }

    // 6. Distorted Electric Guitar Power-Chord Chugging Riff (WaveShaperNode + Amp Cabinet)
    if (track.guitarRiff && track.guitarRiff[step]) {
      const raw = track.guitarRiff[step];
      const isOpenRing = raw < 0;
      const rootMidi = Math.abs(raw);
      const dur = isOpenRing ? stepDur * 2.15 : stepDur * 0.72;
      this._mGuitarChord(rootMidi, time, dur, isOpenRing ? 0.24 : 0.2, !isOpenRing);
    }

    // 7. Screaming Distorted Electric Guitar Lead & Dual-Harmony Voice
    if (track.guitarLead && track.guitarLead[step]) {
      const hz = midiToHz(track.guitarLead[step]);
      this._mGuitarLead(hz, time, stepDur * 1.85, 0.25);
    }
    if (track.guitarHarmony && track.guitarHarmony[step]) {
      const hz = midiToHz(track.guitarHarmony[step]);
      this._mGuitarHarmony(hz, time, stepDur * 1.85, 0.17);
    }
  }

  _mGuitarHarmony(hz, time, dur, vol = 0.17) {
    if (!this.ctx || !this.guitarPreGain || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const d = safeDur(dur, 0.04, 4.0);
    const freq = safeFreq(hz);
    const v = safeGain(vol, 1.0);
    const atk = Math.min(0.01, d * 0.28);
    const holdT = Math.min(t + d - 0.006, Math.max(t + atk + 0.004, t + Math.min(d * 0.65, 0.12)));

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(MIN_EXP_GAIN, t);
    env.gain.linearRampToValueAtTime(v, t + atk);
    if (holdT > t + atk && holdT < t + d) {
      env.gain.setValueAtTime(safeGain(v * 0.82, 1.0), holdT);
    }
    env.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + d);
    env.connect(this.guitarPreGain);

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);
    osc.detune.setValueAtTime(-6, t);
    osc.connect(env);
    osc.start(t);
    osc.stop(t + d + 0.02);
    this._trackAndClean(osc, [env]);
  }

  _mTom(time, pitchId = 1, vol = 0.26) {
    if (!this.ctx || !this.musicFilter || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const v = safeGain(vol, 1.0);
    const pid = Math.round(safeClamp(Number(pitchId), 1, 3, 1));
    const startHz = pid === 1 ? 235 : pid === 2 ? 178 : 128;
    const endHz = pid === 1 ? 128 : pid === 2 ? 94 : 62;
    const dur = 0.15;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const g2 = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(safeFreq(startHz), t);
    osc.frequency.exponentialRampToValueAtTime(safeFreq(endHz), t + 0.11);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(safeFreq(startHz * 1.48), t);
    osc2.frequency.exponentialRampToValueAtTime(safeFreq(endHz * 1.2), t + 0.09);
    g2.gain.setValueAtTime(0.28, t);

    gain.gain.setValueAtTime(MIN_EXP_GAIN, t);
    gain.gain.linearRampToValueAtTime(v, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + dur);

    osc.connect(gain);
    osc2.connect(g2);
    g2.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + dur + 0.025);
    osc2.stop(t + dur + 0.025);
    this._trackAndClean([osc, osc2], [g2, gain]);
  }

  _mCrash(time, vol = 0.14) {
    if (!this.ctx || !this.musicFilter || !this.noiseBuffer || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const v = safeGain(vol, 0.6);
    const dur = 0.62;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(safeFreq(4200), t);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(safeFreq(7400), t);
    bp.Q.setValueAtTime(0.75, t);

    const metal1 = this.ctx.createOscillator();
    const metal2 = this.ctx.createOscillator();
    metal1.type = 'square';
    metal2.type = 'triangle';
    metal1.frequency.setValueAtTime(safeFreq(312), t);
    metal2.frequency.setValueAtTime(safeFreq(468), t);
    const metalGain = this.ctx.createGain();
    metalGain.gain.setValueAtTime(0.08, t);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(MIN_EXP_GAIN, t);
    gain.gain.linearRampToValueAtTime(v, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + dur);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(gain);
    metal1.connect(metalGain);
    metal2.connect(metalGain);
    metalGain.connect(hp);
    gain.connect(this.musicFilter);

    const offset = Math.abs((t * 2.3) % 0.7);
    src.start(t, offset);
    metal1.start(t);
    metal2.start(t);
    src.stop(t + dur + 0.03);
    metal1.stop(t + dur + 0.03);
    metal2.stop(t + dur + 0.03);
    this._trackAndClean([src, metal1, metal2], [hp, bp, metalGain, gain]);
  }

  _mGuitarChord(rootMidi, time, dur, vol = 0.22, palmMute = false) {
    if (!this.ctx || !this.guitarPreGain || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const d = safeDur(dur, 0.04, 4.0);
    const v = safeGain(vol, 1.0);
    const atk = Math.min(0.005, d * 0.25);

    // Authentic crunchy power chord: Root + Perfect Fifth (+7) + Octave (+12)
    const notes = palmMute ? [rootMidi, rootMidi + 7] : [rootMidi, rootMidi + 7, rootMidi + 12];
    const perGain = this.ctx.createGain();
    perGain.gain.setValueAtTime(MIN_EXP_GAIN, t);
    perGain.gain.linearRampToValueAtTime(v, t + atk);
    if (palmMute) {
      const midT = Math.max(t + atk + 0.004, t + d * 0.55);
      if (midT < t + d - 0.004) {
        perGain.gain.exponentialRampToValueAtTime(safeGain(v * 0.22, 1.0), midT);
      }
    }
    perGain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + d);
    perGain.connect(this.guitarPreGain);

    const oscs = [];
    const extraNodes = [perGain];
    for (let i = 0; i < notes.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(midiToHz(notes[i]), t);
      osc.detune.setValueAtTime(i === 1 ? 4 : i === 2 ? -4 : 0, t);
      const vGain = this.ctx.createGain();
      vGain.gain.setValueAtTime(i === 0 ? 0.55 : i === 1 ? 0.42 : 0.24, t);
      osc.connect(vGain);
      vGain.connect(perGain);
      osc.start(t);
      osc.stop(t + d + 0.02);
      oscs.push(osc);
      extraNodes.push(vGain);
    }
    this._trackAndClean(oscs, extraNodes);
  }

  _mGuitarLead(hz, time, dur, vol = 0.25) {
    if (!this.ctx || !this.guitarPreGain || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const d = safeDur(dur, 0.04, 4.0);
    const freq = safeFreq(hz);
    const v = safeGain(vol, 1.0);
    const atk = Math.min(0.008, d * 0.25);
    const holdT = Math.min(t + d - 0.006, Math.max(t + atk + 0.004, t + Math.min(d * 0.65, 0.12)));

    // Dual layered sawtooth + square oscillators with slight chorus detune for singing DS rock lead
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(MIN_EXP_GAIN, t);
    env.gain.linearRampToValueAtTime(v, t + atk);
    if (holdT > t + atk && holdT < t + d) {
      env.gain.setValueAtTime(safeGain(v * 0.85, 1.0), holdT);
    }
    env.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + d);
    env.connect(this.guitarPreGain);

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, t);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.setValueAtTime(freq, t);
    osc2.detune.setValueAtTime(8, t);

    const g2 = this.ctx.createGain();
    g2.gain.setValueAtTime(0.42, t);

    osc1.connect(env);
    osc2.connect(g2);
    g2.connect(env);
    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + d + 0.02);
    osc2.stop(t + d + 0.02);
    this._trackAndClean([osc1, osc2], [g2, env]);
  }

  _mKick(time, vol = 0.4) {
    if (!this.ctx || !this.musicFilter || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const v = safeGain(vol, 1.2);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(safeFreq(148), t);
    osc.frequency.exponentialRampToValueAtTime(safeFreq(42), t + 0.095);
    gain.gain.setValueAtTime(MIN_EXP_GAIN, t);
    gain.gain.linearRampToValueAtTime(v, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + 0.15);
    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(t);
    osc.stop(t + 0.17);
    this._trackAndClean(osc, [gain]);
  }

  _mSnare(time, vol = 0.2, gated = false) {
    if (!this.ctx || !this.musicFilter || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const v = safeGain(vol, 1.0);
    const dur = safeDur(gated ? 0.16 : 0.11, 0.04, 1.0);
    // Crisp filtered noise snap
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(safeFreq(gated ? 1450 : 2100), t);
      filter.Q.setValueAtTime(0.9, t);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(MIN_EXP_GAIN, t);
      gain.gain.linearRampToValueAtTime(v, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicFilter);
      const offset = Math.abs((t * 3.7) % 0.8);
      src.start(t, offset);
      src.stop(t + dur + 0.025);
      this._trackAndClean(src, [filter, gain]);
    }
    // Tight punchy drum body
    const body = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(safeFreq(210), t);
    body.frequency.exponentialRampToValueAtTime(safeFreq(105), t + 0.06);
    bGain.gain.setValueAtTime(safeGain(v * 0.55, 1.0), t);
    bGain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + 0.075);
    body.connect(bGain);
    bGain.connect(this.musicFilter);
    body.start(t);
    body.stop(t + 0.09);
    this._trackAndClean(body, [bGain]);
  }

  _mHat(time, open = false, vol = 0.06) {
    if (!this.ctx || !this.musicFilter || !this.noiseBuffer || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const v = safeGain(vol, 0.8);
    const dur = safeDur(open ? 0.09 : 0.035, 0.02, 0.5);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(safeFreq(6200), t);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(MIN_EXP_GAIN, t);
    gain.gain.linearRampToValueAtTime(v, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + dur);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.musicFilter);
    const offset = Math.abs((t * 5.3) % 0.9);
    src.start(t, offset);
    src.stop(t + dur + 0.025);
    this._trackAndClean(src, [hp, gain]);
  }

  _mSynth(hz, time, dur, opts = {}) {
    if (!this.ctx || !this.musicFilter || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const d = safeDur(dur, 0.03, 4.0);
    const freq = safeFreq(hz);
    const v = safeGain(opts.vol ?? 0.15, 1.0);
    const atk = Math.min(0.008, d * 0.3);

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = opts.wave || 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    filter.type = 'lowpass';
    const cut = safeFreq(opts.cutoff ?? 2400, 2400);
    const peak = safeFreq(opts.cutoffPeak ?? cut, cut);
    filter.frequency.setValueAtTime(peak, t);
    if (peak !== cut) {
      filter.frequency.exponentialRampToValueAtTime(safeFreq(Math.max(120, cut), 240), t + Math.min(d, 0.14));
    }
    if (opts.q) filter.Q.setValueAtTime(safeClamp(opts.q, 0.1, 20, 1), t);

    gain.gain.setValueAtTime(MIN_EXP_GAIN, t);
    gain.gain.linearRampToValueAtTime(v, t + atk);
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + d);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(t);
    osc.stop(t + d + 0.02);

    const srcs = [osc];
    // Optional subtle detuned chorus voice for lush retro synthwave & cosmic leads
    if (opts.detune) {
      const osc2 = this.ctx.createOscillator();
      osc2.type = opts.wave || 'sawtooth';
      osc2.frequency.setValueAtTime(freq, t);
      osc2.detune.setValueAtTime(safeClamp(opts.detune, -1200, 1200, 0), t);
      osc2.connect(filter);
      osc2.start(t);
      osc2.stop(t + d + 0.02);
      srcs.push(osc2);
    }
    this._trackAndClean(srcs, [filter, gain]);
  }

  _mPad(hz, time, dur, opts = {}) {
    if (!this.ctx || !this.musicFilter || this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const t = Math.max(safeFinite(this.ctx.currentTime, 0), safeFinite(time, 0));
    const d = safeDur(dur, 0.08, 6.0);
    const freq = safeFreq(hz);
    const v = safeGain(opts.vol ?? 0.05, 0.8);
    const atk = Math.min(0.14, d * 0.22);
    const holdT = Math.min(t + d - 0.015, Math.max(t + atk + 0.01, t + d * 0.72));

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = opts.wave || 'triangle';
    osc.frequency.setValueAtTime(freq, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(safeFreq(opts.cutoff ?? 1400, 1400), t);

    gain.gain.setValueAtTime(MIN_EXP_GAIN, t);
    gain.gain.linearRampToValueAtTime(v, t + atk);
    if (holdT > t + atk && holdT < t + d) {
      gain.gain.setValueAtTime(safeGain(v * 0.85, 0.8), holdT);
    }
    gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, t + d);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(t);
    osc.stop(t + d + 0.03);
    this._trackAndClean(osc, [filter, gain]);
  }

  updateEngine(speedRatio, isBoosting, isDrifting, driftTier, isPlaying) {
    if (!this.unlocked || !this.ctx || !this.engineGain || !this.screechGain) return;
    const now = safeFinite(this.ctx.currentTime, 0);

    if (!isPlaying || this.muted || this.tabHidden || this.ctx.state !== 'running') {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const clamped = safeClamp(Number(speedRatio), 0, 1.5, 0);
    const safeTier = safeClamp(Number(driftTier), 0, 2, 0);
    const baseFreq = safeFreq(58 + clamped * 112 + (isBoosting ? 42 : 0), 60);
    const filterFreq = safeFreq(260 + clamped * 520 + (isBoosting ? 350 : 0), 280);
    const engGain = safeClamp(0.055 + Math.min(1, clamped) * 0.065 + (isBoosting ? 0.03 : 0), 0, 0.35, 0.055);

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(safeFreq(baseFreq * 1.98, 120), now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(filterFreq, now, 0.06);
    this.engineGain.gain.setTargetAtTime(engGain, now, 0.06);

    const screechTarget = isDrifting && clamped > 0.25 ? safeClamp(0.045 + safeTier * 0.018, 0, 0.2, 0) : 0;
    const screechFreq = safeFreq(1380 + safeTier * 360 + Math.min(1, clamped) * 240, 1400);
    this.screechFilter.frequency.setTargetAtTime(screechFreq, now, 0.06);
    this.screechGain.gain.setTargetAtTime(screechTarget, now, 0.04);
  }

  _tone(freqStart, freqEnd, duration, type = 'triangle', vol = 0.25, delay = 0) {
    if (!this.unlocked || this.muted || this.tabHidden || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running' || this.activeVoices >= MAX_CONCURRENT_VOICES + 12) return;
    try {
      const del = Math.max(0, safeFinite(Number(delay), 0));
      const now = safeFinite(this.ctx.currentTime, 0) + del;
      const d = safeDur(Number(duration), 0.02, 4.0);
      const f0 = safeFreq(Number(freqStart), 440);
      const f1 = safeFreq(Number(freqEnd), f0);
      const v = safeGain(Number(vol), 1.0);
      const atk = Math.min(0.008, d * 0.35);

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(f0, now);
      if (f1 !== f0) {
        osc.frequency.exponentialRampToValueAtTime(f1, now + d);
      }
      gain.gain.setValueAtTime(MIN_EXP_GAIN, now);
      gain.gain.linearRampToValueAtTime(v, now + atk);
      gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, now + d);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + d + 0.02);
      this._trackAndClean(osc, [gain]);
    } catch {
      // Ignore malformed one-shot SFX safely
    }
  }

  _noiseBurst(duration, freq = 800, q = 1.0, vol = 0.28, delay = 0) {
    if (!this.unlocked || this.muted || this.tabHidden || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (this.ctx.state !== 'running' || this.activeVoices >= MAX_CONCURRENT_VOICES + 12) return;
    try {
      const del = Math.max(0, safeFinite(Number(delay), 0));
      const now = safeFinite(this.ctx.currentTime, 0) + del;
      const d = safeDur(Number(duration), 0.02, 3.0);
      const f0 = safeFreq(Number(freq), 800);
      const f1 = safeFreq(Math.max(80, f0 * 0.2), 160);
      const safeQ = safeClamp(Number(q), 0.1, 20, 1.0);
      const v = safeGain(Number(vol), 1.0);

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(f0, now);
      filter.frequency.exponentialRampToValueAtTime(f1, now + d);
      filter.Q.setValueAtTime(safeQ, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(v, now);
      gain.gain.exponentialRampToValueAtTime(MIN_EXP_GAIN, now + d);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, Math.random() * 0.5);
      src.stop(now + d + 0.03);
      this._trackAndClean(src, [filter, gain]);
    } catch {
      // Ignore malformed noise burst safely
    }
  }

  getDiagnostics() {
    return {
      unlocked: this.unlocked,
      state: this.ctx ? this.ctx.state : 'uninitialized',
      muted: this.muted,
      tabHidden: this.tabHidden,
      track: this.currentTrackId,
      sequencerRunning: Boolean(this.schedulerTimer),
      hasLimiter: Boolean(this.compressor && this.compressor.ratio.value >= 10),
      hasStateChangeHook: Boolean(this.ctx && typeof this.ctx.onstatechange === 'function'),
      activeVoices: this.activeVoices,
      totalVoicesCreated: this.totalVoicesCreated,
      totalVoicesCleaned: this.totalVoicesCleaned,
      nextNoteTime: this.nextNoteTime,
      silentUnlockPlayed: this.silentUnlockPlayed,
      silentUnlockCount: this.silentUnlockCount,
      audioSessionType: (typeof navigator !== 'undefined' && 'audioSession' in navigator) ? navigator.audioSession.type : 'unsupported',
    };
  }

  playUiClick() {
    this._tone(620, 880, 0.06, 'sine', 0.16);
  }

  playRouletteTick(step = 0) {
    const notes = [523, 587, 659, 784, 880, 1046];
    const f = notes[step % notes.length];
    this._tone(f, f * 1.04, 0.055, 'triangle', 0.15);
  }

  playItemAcquired() {
    this._tone(587, 587, 0.09, 'square', 0.12, 0);
    this._tone(784, 784, 0.09, 'square', 0.12, 0.075);
    this._tone(1046, 1174, 0.22, 'triangle', 0.22, 0.15);
  }

  playBoxShatter() {
    this._tone(480, 1150, 0.14, 'triangle', 0.18);
    this._noiseBurst(0.12, 2600, 1.5, 0.18);
  }

  playRocketFire() {
    this._tone(280, 85, 0.28, 'sawtooth', 0.16);
    this._noiseBurst(0.32, 1800, 0.8, 0.25);
  }

  playSpreadFire() {
    this._tone(240, 68, 0.2, 'sawtooth', 0.22);
    this._noiseBurst(0.16, 1400, 1.1, 0.26);
  }

  playMinigunShot() {
    this._tone(520 + Math.random() * 80, 150, 0.055, 'square', 0.09);
    this._noiseBurst(0.045, 2200, 1.0, 0.1);
  }

  playMineDrop() {
    this._tone(360, 160, 0.12, 'triangle', 0.2);
    this._tone(820, 820, 0.06, 'sine', 0.1, 0.09);
  }

  playShieldOn() {
    this._tone(330, 660, 0.24, 'sine', 0.2, 0);
    this._tone(495, 990, 0.28, 'triangle', 0.18, 0.06);
  }

  playBoost() {
    this._tone(180, 620, 0.28, 'sawtooth', 0.14);
    this._noiseBurst(0.35, 1600, 0.9, 0.2);
  }

  playHit(isConfirm = false) {
    if (isConfirm) {
      this._tone(980, 1380, 0.075, 'triangle', 0.18);
    } else {
      this._tone(210, 95, 0.14, 'sawtooth', 0.2);
      this._noiseBurst(0.09, 900, 1.2, 0.16);
    }
  }

  playExplosion(distRatio = 1) {
    const vol = safeClamp(Number(distRatio), 0.08, 1, 0.5);
    this._tone(130, 32, 0.48, 'sawtooth', 0.28 * vol);
    this._noiseBurst(0.55, 1200, 0.7, 0.48 * vol);
  }

  playBump() {
    this._tone(160, 72, 0.09, 'triangle', 0.15);
  }

  playHonk() {
    // Playful arcade twin-tone kart horn ("beep-beep!")
    this._tone(466, 466, 0.08, 'sawtooth', 0.11, 0);
    this._tone(587, 587, 0.08, 'triangle', 0.1, 0);
    this._tone(466, 466, 0.13, 'sawtooth', 0.12, 0.105);
    this._tone(587, 587, 0.13, 'triangle', 0.11, 0.105);
  }

  playCountdown(isGo = false) {
    if (isGo) {
      this._tone(523, 523, 0.12, 'square', 0.14, 0);
      this._tone(1046, 1046, 0.36, 'triangle', 0.24, 0.04);
    } else {
      this._tone(440, 420, 0.14, 'triangle', 0.2);
    }
  }

  playMatchEnd() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => {
      this._tone(n, n, idx === 3 ? 0.45 : 0.14, 'triangle', 0.2, idx * 0.11);
    });
  }

  playUnlock() {
    // Celebratory sparkling coin / legendary unlock chime!
    const notes = [587, 740, 880, 1175, 1480];
    notes.forEach((n, idx) => {
      this._tone(n, n * 1.01, idx === 4 ? 0.38 : 0.11, 'triangle', 0.22, idx * 0.065);
    });
  }
}
