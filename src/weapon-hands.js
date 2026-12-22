// First-person arms: per hand, in gun-group space (x right, y up, -z toward the muzzle)
export const ARMS = {
  m16: {
    r: { at: [0.016, -0.09, 0.085],   fingers: [0, -0.35, -1],   palm: [-1, 0, 0], elbow: [0.14, -0.3, 0.5],   shape: 'grip' },
    l: { at: [-0.016, -0.085, -0.235], fingers: [0, -0.3, -1],    palm: [1, 0, 0],  elbow: [-0.36, -0.3, 0.3],  shape: 'foregrip' },
  },
  m24: {
    r: { at: [0.016, -0.08, 0.07],    fingers: [0, -0.35, -1],   palm: [-1, 0, 0], elbow: [0.14, -0.3, 0.5],   shape: 'grip' },
    l: { at: [0, -0.05, -0.2],        fingers: [0.55, 0, -0.83], palm: [0, 1, 0],  elbow: [-0.4, -0.3, 0.35],  shape: 'hold' },
  },
  m9: {
    r: { at: [0.014, -0.075, -0.005], fingers: [0, -0.25, -1],   palm: [-1, 0, 0], elbow: [0.1, -0.2, 0.45], elbowAim: [0.2, -0.42, 0.3],   shape: 'grip' },
    l: { at: [-0.02, -0.09, -0.02],   fingers: [0.12, -0.45, -1], palm: [1, 0, 0.2], elbow: [-0.28, -0.26, 0.4], elbowAim: [-0.24, -0.44, 0.28], shape: 'support' },
  },
  deagle: {
    r: { at: [0.016, -0.08, -0.005],  fingers: [0, -0.25, -1],   palm: [-1, 0, 0], elbow: [0.1, -0.2, 0.45], elbowAim: [0.2, -0.42, 0.3],   shape: 'grip' },
    l: { at: [-0.022, -0.095, -0.02], fingers: [0.12, -0.45, -1], palm: [1, 0, 0.2], elbow: [-0.28, -0.26, 0.4], elbowAim: [-0.24, -0.44, 0.28], shape: 'support' },
  },
};

export const FP = {
  wristBack: 0.085,
  palmDepth: 0.022,
  grips: {
    grip:     { rest: [1.25, 1.2, 0.6], Index: [0.25, 0.35, 0.2], thumb: [0.9, 0.35] },
    support:  { rest: [1.2, 1.15, 0.6], thumb: [0.8, 0.3] },
    foregrip: { rest: [1.25, 1.2, 0.6], thumb: [0.9, 0.35] },
    hold:     { rest: [0.9, 1.05, 0.55], thumb: [0.4, 0.25] },
  },
  shoulder: { r: [0.05, -0.1, 0.6], l: [-0.42, -0.1, 0.6] },
};
