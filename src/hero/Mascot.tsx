import { useEffect, useRef, useState } from 'react';
import { CycleClock, Frame, TIMING, clamp01 } from './clock';
import { LAYOUT, LIKE_IN_HOLD_BOX } from './layout';

/** public/ files resolved against the deploy base ("/" locally, "/<repo>/" on GitHub Pages) */
const asset = (name: string) => `${import.meta.env.BASE_URL}assets/${name}`;

export const MASCOT_ASSETS = {
  hold: asset('mascot-hold.webp'),
  like: asset('mascot-like.webp'),
  holdCoin: asset('mascot-hold-coin-mask.png'),
  likeCoin: asset('mascot-like-coin-mask.png'),
} as const;

type Pose = 'hold' | 'like';

/**
 * The two poses are separate renders (different canvas; armour and coin are
 * re-rendered, and the coin rim hidden by the hand in "hold" sits ~40 px further
 * left in "like"), so a static arm patch would show a doubled coin rim.
 *
 * Instead the switch is a short radial wipe (POSE_SWITCH_MS) centred on the
 * viewer-left hand: both hands swap within the first ~half of it, then the
 * rest of the (head-aligned, near-identical) body follows. The hold layer is
 * masked with the exact inverse, so the two images never sit on top of each
 * other except inside the soft wipe edge.
 */
export const POSE_SWITCH_MS = 260;
/** Wipe origin in hold-box px: between the gripping hand (hold) and the thumb (like). */
const WIPE_ORIGIN = { x: 249, y: 741 };
const WIPE_FEATHER = 90;
/** Farthest silhouette point from the origin (bottom-right of the box) + feather. */
const WIPE_MAX = Math.hypot(1132 - WIPE_ORIGIN.x, 1424.5 - WIPE_ORIGIN.y) + WIPE_FEATHER;

/**
 * 0 = hold, 1 = like; driven by the shared clock (ms since cycle start).
 * Like starts exactly at TIMING.likeAt (6 s); the return starts exactly at
 * 00:00 (15 s). Hold is kept through the result pause and reset.
 */
function likeAmount(f: Frame, reduced: boolean): number {
  const p =
    f.t < TIMING.likeAt
      ? 0
      : f.t < TIMING.countdown
        ? clamp01((f.t - TIMING.likeAt) / POSE_SWITCH_MS)
        : 1 - clamp01((f.t - TIMING.countdown) / POSE_SWITCH_MS);
  return reduced ? (p > 0.5 ? 1 : 0) : p;
}

function PoseLayer({
  pose,
  src,
  coinMask,
  style,
  layerRef,
}: {
  pose: Pose;
  src: string;
  coinMask: string;
  style?: React.CSSProperties;
  layerRef: React.Ref<HTMLDivElement>;
}) {
  const { mascot, mascotShade } = LAYOUT;
  // Shade overlay is placed in artboard coords, but masked by this pose's alpha.
  const shadeStyle = {
    left: -mascot.left,
    top: mascotShade.top - mascot.top,
    width: 1080,
    height: mascotShade.height,
  };
  return (
    <div className={`mascot__pose mascot__pose--${pose}`} ref={layerRef} style={style}>
      <img className="mascot__img" src={src} alt="" draggable={false} decoding="async" />
      <div
        className="mascot__shade"
        style={{
          ...shadeStyle,
          WebkitMaskImage: `url(${src})`,
          maskImage: `url(${src})`,
          // mask box = pose box (size via CSS var); shift it into the shade element's space
          WebkitMaskPosition: `${-shadeStyle.left}px ${-shadeStyle.top}px`,
          maskPosition: `${-shadeStyle.left}px ${-shadeStyle.top}px`,
        }}
      />
      <div
        className="mascot__glint"
        style={{ WebkitMaskImage: `url(${coinMask})`, maskImage: `url(${coinMask})` }}
      >
        <span className="mascot__glint-band" />
      </div>
    </div>
  );
}

interface Props {
  clock: CycleClock;
  reduced: boolean;
  /** Keep the two-handed coin pose for the whole loop (no like gesture). */
  holdOnly?: boolean;
}

export function Mascot({ clock, reduced, holdOnly = false }: Props) {
  const [pose, setPose] = useState<Pose>('hold');
  const holdRef = useRef<HTMLDivElement>(null);
  const likeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const { mascot } = LAYOUT;
    // like layer is offset inside the hold box; express the wipe origin in its own coords
    const likeOrigin = {
      x: WIPE_ORIGIN.x - (mascot.width * LIKE_IN_HOLD_BOX.left) / 100,
      y: WIPE_ORIGIN.y - (mascot.height * LIKE_IN_HOLD_BOX.top) / 100,
    };
    let last = -1;
    return clock.onFrame((f) => {
      const amount = holdOnly ? 0 : likeAmount(f, reduced);
      if (amount === last) return;
      last = amount;
      setPose(amount >= 0.5 ? 'like' : 'hold'); // React bails out when unchanged
      const hold = holdRef.current;
      const like = likeRef.current;
      if (!hold || !like) return;
      const setMask = (el: HTMLDivElement, value: string) => {
        el.style.webkitMaskImage = value;
        el.style.maskImage = value;
      };
      if (amount <= 0 || amount >= 1) {
        // resting states: one crisp image, no masks
        hold.style.visibility = amount >= 1 ? 'hidden' : '';
        like.style.visibility = amount >= 1 ? '' : 'hidden';
        setMask(hold, '');
        setMask(like, '');
        return;
      }
      const r = WIPE_MAX * amount * amount; // ease-in: slow over the hands, fast over the body
      const inner = (r - WIPE_FEATHER).toFixed(1);
      const outer = r.toFixed(1);
      hold.style.visibility = '';
      like.style.visibility = '';
      setMask(
        hold,
        `radial-gradient(circle at ${WIPE_ORIGIN.x}px ${WIPE_ORIGIN.y}px, transparent ${inner}px, #000 ${outer}px)`,
      );
      setMask(
        like,
        `radial-gradient(circle at ${likeOrigin.x.toFixed(1)}px ${likeOrigin.y.toFixed(1)}px, #000 ${inner}px, transparent ${outer}px)`,
      );
    });
  }, [clock, reduced, holdOnly]);

  const { mascot } = LAYOUT;
  const shadeMaskSize = (pose: Pose) =>
    pose === 'hold'
      ? `${mascot.width}px ${mascot.height}px`
      : `${(mascot.width * LIKE_IN_HOLD_BOX.width) / 100}px ${(mascot.height * LIKE_IN_HOLD_BOX.height) / 100}px`;

  return (
    <div
      className="mascot"
      style={
        {
          left: mascot.left,
          top: mascot.top,
          width: mascot.width,
          height: mascot.height,
          '--shade-mask-hold': shadeMaskSize('hold'),
          '--shade-mask-like': shadeMaskSize('like'),
        } as React.CSSProperties
      }
      data-pose={pose}
    >
      {/* one shared container for both poses: breathing never offsets one pose against the other */}
      <div className="mascot__breath">
        <PoseLayer pose="hold" src={MASCOT_ASSETS.hold} coinMask={MASCOT_ASSETS.holdCoin} layerRef={holdRef} />
        <PoseLayer
          pose="like"
          src={MASCOT_ASSETS.like}
          coinMask={MASCOT_ASSETS.likeCoin}
          layerRef={likeRef}
          style={{
            left: `${LIKE_IN_HOLD_BOX.left}%`,
            top: `${LIKE_IN_HOLD_BOX.top}%`,
            width: `${LIKE_IN_HOLD_BOX.width}%`,
            height: `${LIKE_IN_HOLD_BOX.height}%`,
            visibility: 'hidden',
          }}
        />
      </div>
    </div>
  );
}
