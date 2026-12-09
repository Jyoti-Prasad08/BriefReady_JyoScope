"use client";

import React from "react";

export interface StickmanPose {
  bodyX: number;
  bodyY: number;
  torsoTilt: number;
  headTilt: number;
  leftShoulder: number;
  leftElbow: number;
  rightShoulder: number;
  rightElbow: number;
  leftHip: number;
  leftKnee: number;
  rightHip: number;
  rightKnee: number;
  shadowScale: number;
}

export type StickmanScene =
  | "hero"
  | "gap"
  | "product"
  | "pipeline"
  | "trust"
  | "tryit"
  | "rail";

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

function interpolatePose(a: StickmanPose, b: StickmanPose, t: number): StickmanPose {
  return {
    bodyX: lerp(a.bodyX, b.bodyX, t),
    bodyY: lerp(a.bodyY, b.bodyY, t),
    torsoTilt: lerp(a.torsoTilt, b.torsoTilt, t),
    headTilt: lerp(a.headTilt, b.headTilt, t),
    leftShoulder: lerp(a.leftShoulder, b.leftShoulder, t),
    leftElbow: lerp(a.leftElbow, b.leftElbow, t),
    rightShoulder: lerp(a.rightShoulder, b.rightShoulder, t),
    rightElbow: lerp(a.rightElbow, b.rightElbow, t),
    leftHip: lerp(a.leftHip, b.leftHip, t),
    leftKnee: lerp(a.leftKnee, b.leftKnee, t),
    rightHip: lerp(a.rightHip, b.rightHip, t),
    rightKnee: lerp(a.rightKnee, b.rightKnee, t),
    shadowScale: lerp(a.shadowScale, b.shadowScale, t),
  };
}

const STAND_WAVE: StickmanPose = {
  bodyX: 0,
  bodyY: 0,
  torsoTilt: -4,
  headTilt: 6,
  leftShoulder: 28,
  leftElbow: -18,
  rightShoulder: -135,
  rightElbow: -38,
  leftHip: 10,
  leftKnee: 6,
  rightHip: -10,
  rightKnee: 6,
  shadowScale: 1,
};

const POINT_RIGHT: StickmanPose = {
  bodyX: 2,
  bodyY: 0,
  torsoTilt: 8,
  headTilt: -4,
  leftShoulder: 36,
  leftElbow: -25,
  rightShoulder: -88,
  rightElbow: -4,
  leftHip: 14,
  leftKnee: 4,
  rightHip: -14,
  rightKnee: 8,
  shadowScale: 1,
};

const GAP_HANG: StickmanPose = {
  bodyX: 0,
  bodyY: 16,
  torsoTilt: 4,
  headTilt: -10,
  leftShoulder: -162,
  leftElbow: -12,
  rightShoulder: -158,
  rightElbow: 10,
  leftHip: 16,
  leftKnee: 24,
  rightHip: -8,
  rightKnee: 30,
  shadowScale: 0.4,
};

const GAP_RIM_CLIMB: StickmanPose = {
  bodyX: 8,
  bodyY: -4,
  torsoTilt: 14,
  headTilt: -6,
  leftShoulder: -65,
  leftElbow: -50,
  rightShoulder: -42,
  rightElbow: -62,
  leftHip: 34,
  leftKnee: -42,
  rightHip: -18,
  rightKnee: 14,
  shadowScale: 0.9,
};

const WALK_A: StickmanPose = {
  bodyX: 0,
  bodyY: -1,
  torsoTilt: 10,
  headTilt: -4,
  leftShoulder: -36,
  leftElbow: -22,
  rightShoulder: 34,
  rightElbow: -24,
  leftHip: 32,
  leftKnee: 16,
  rightHip: -30,
  rightKnee: 24,
  shadowScale: 0.92,
};

const WALK_B: StickmanPose = {
  bodyX: 0,
  bodyY: 1,
  torsoTilt: 10,
  headTilt: -4,
  leftShoulder: 34,
  leftElbow: -24,
  rightShoulder: -36,
  rightElbow: -22,
  leftHip: -30,
  leftKnee: 24,
  rightHip: 32,
  rightKnee: 16,
  shadowScale: 0.92,
};

const FIREWALL_STOP: StickmanPose = {
  bodyX: 0,
  bodyY: 0,
  torsoTilt: -10,
  headTilt: 4,
  leftShoulder: 32,
  leftElbow: -35,
  rightShoulder: -92,
  rightElbow: -72,
  leftHip: 26,
  leftKnee: 10,
  rightHip: -22,
  rightKnee: 18,
  shadowScale: 1.05,
};

const TRUST_HOIST: StickmanPose = {
  bodyX: 0,
  bodyY: -2,
  torsoTilt: -6,
  headTilt: -6,
  leftShoulder: -135,
  leftElbow: -16,
  rightShoulder: 46,
  rightElbow: -34,
  leftHip: 22,
  leftKnee: 14,
  rightHip: -18,
  rightKnee: 12,
  shadowScale: 1,
};

const TRUST_JUMP: StickmanPose = {
  bodyX: 0,
  bodyY: -14,
  torsoTilt: 0,
  headTilt: -8,
  leftShoulder: -145,
  leftElbow: -18,
  rightShoulder: -145,
  rightElbow: 18,
  leftHip: 26,
  leftKnee: 36,
  rightHip: -26,
  rightKnee: 36,
  shadowScale: 0.55,
};

const TRYIT_LEAP: StickmanPose = {
  bodyX: 4,
  bodyY: -12,
  torsoTilt: 22,
  headTilt: -10,
  leftShoulder: -120,
  leftElbow: -14,
  rightShoulder: -65,
  rightElbow: -10,
  leftHip: 40,
  leftKnee: 32,
  rightHip: -34,
  rightKnee: 22,
  shadowScale: 0.5,
};

const TRYIT_LAND: StickmanPose = {
  bodyX: 0,
  bodyY: 2,
  torsoTilt: 8,
  headTilt: 0,
  leftShoulder: -42,
  leftElbow: -20,
  rightShoulder: 42,
  rightElbow: -20,
  leftHip: 24,
  leftKnee: -22,
  rightHip: -24,
  rightKnee: 22,
  shadowScale: 1.1,
};

export function getScenePose(scene: StickmanScene, progress: number): StickmanPose {
  const p = Math.min(1, Math.max(0, progress));
  switch (scene) {
    case "hero": {
      const waveSwing = Math.sin(p * Math.PI * 6) * 14;
      const base =
        p < 0.35
          ? { ...STAND_WAVE, rightElbow: STAND_WAVE.rightElbow + waveSwing }
          : interpolatePose(STAND_WAVE, POINT_RIGHT, (p - 0.35) / 0.35);
      return base;
    }
    case "gap": {
      return interpolatePose(GAP_HANG, GAP_RIM_CLIMB, p);
    }
    case "product": {
      const stride = (Math.sin(p * Math.PI * 10) + 1) / 2;
      const walk = interpolatePose(WALK_A, WALK_B, stride);
      const tapDip = Math.abs(Math.sin(p * Math.PI * 5)) > 0.85 ? 18 : 0;
      return { ...walk, rightShoulder: walk.rightShoulder - tapDip };
    }
    case "pipeline": {
      if (p < 0.65) {
        const stride = (Math.sin(p * Math.PI * 12) + 1) / 2;
        const carry = interpolatePose(WALK_A, WALK_B, stride);
        return {
          ...carry,
          leftShoulder: -65,
          leftElbow: -42,
          rightShoulder: -55,
          rightElbow: -48,
        };
      }
      return interpolatePose(WALK_A, FIREWALL_STOP, (p - 0.65) / 0.25);
    }
    case "trust": {
      if (p < 0.72) {
        return interpolatePose(TRUST_HOIST, { ...TRUST_HOIST, rightShoulder: 65 }, p / 0.72);
      }
      return interpolatePose(TRUST_HOIST, TRUST_JUMP, (p - 0.72) / 0.28);
    }
    case "tryit": {
      if (p < 0.65) {
        return interpolatePose(WALK_A, TRYIT_LEAP, p / 0.65);
      }
      return interpolatePose(TRYIT_LEAP, TRYIT_LAND, (p - 0.65) / 0.35);
    }
    case "rail": {
      const climbStride = (Math.sin(p * Math.PI * 14) + 1) / 2;
      return interpolatePose(GAP_HANG, GAP_RIM_CLIMB, climbStride);
    }
  }
}

export function Stickman({
  scene = "hero",
  progress = 0,
  pose: overridePose,
  width = 64,
  height = 88,
  className = "",
}: {
  scene?: StickmanScene;
  progress?: number;
  pose?: StickmanPose;
  width?: number;
  height?: number;
  className?: string;
}) {
  const pose = overridePose ?? getScenePose(scene, progress);

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 80 110"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`pointer-events-none select-none ${className}`}
    >
      {/* Ground Shadow */}
      <ellipse
        cx="40"
        cy="102"
        rx="16"
        ry="3.5"
        fill="currentColor"
        opacity={0.14 * pose.shadowScale}
        style={{
          transform: `translate(${pose.bodyX}px, 0px) scale(${pose.shadowScale})`,
          transformOrigin: "40px 102px",
        }}
      />

      {/* Articulated Body Group */}
      <g
        style={{
          transform: `translate(${pose.bodyX}px, ${pose.bodyY}px) rotate(${pose.torsoTilt}deg)`,
          transformOrigin: "40px 66px",
        }}
      >
        {/* Head */}
        <g
          style={{
            transform: `rotate(${pose.headTilt}deg)`,
            transformOrigin: "40px 36px",
          }}
        >
          <circle cx="40" cy="24" r="8.5" fill="currentColor" />
        </g>

        {/* Torso Spine */}
        <line
          x1="40"
          y1="34"
          x2="40"
          y2="66"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Left Arm */}
        <g
          style={{
            transform: `rotate(${pose.leftShoulder}deg)`,
            transformOrigin: "40px 40px",
          }}
        >
          <line
            x1="40"
            y1="40"
            x2="26"
            y2="52"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <g
            style={{
              transform: `rotate(${pose.leftElbow}deg)`,
              transformOrigin: "26px 52px",
            }}
          >
            <line
              x1="26"
              y1="52"
              x2="18"
              y2="64"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* Right Arm */}
        <g
          style={{
            transform: `rotate(${pose.rightShoulder}deg)`,
            transformOrigin: "40px 40px",
          }}
        >
          <line
            x1="40"
            y1="40"
            x2="54"
            y2="52"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <g
            style={{
              transform: `rotate(${pose.rightElbow}deg)`,
              transformOrigin: "54px 52px",
            }}
          >
            <line
              x1="54"
              y1="52"
              x2="62"
              y2="64"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* Left Leg */}
        <g
          style={{
            transform: `rotate(${pose.leftHip}deg)`,
            transformOrigin: "40px 66px",
          }}
        >
          <line
            x1="40"
            y1="66"
            x2="33"
            y2="83"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <g
            style={{
              transform: `rotate(${pose.leftKnee}deg)`,
              transformOrigin: "33px 83px",
            }}
          >
            <line
              x1="33"
              y1="83"
              x2="30"
              y2="98"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* Right Leg */}
        <g
          style={{
            transform: `rotate(${pose.rightHip}deg)`,
            transformOrigin: "40px 66px",
          }}
        >
          <line
            x1="40"
            y1="66"
            x2="47"
            y2="83"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <g
            style={{
              transform: `rotate(${pose.rightKnee}deg)`,
              transformOrigin: "47px 83px",
            }}
          >
            <line
              x1="47"
              y1="83"
              x2="50"
              y2="98"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </g>
        </g>
      </g>
    </svg>
  );
}
