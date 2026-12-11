import { forwardRef } from 'react';
import { LAYOUT } from './layout';

interface Props {
  onStart: () => void;
}

/**
 * "START CHALLENGE" — vector recreation of the Figma button (node 5125:9108):
 * #121111 pill, 8 px gradient stroke (sampled from the frame), crisp live text.
 * The decorative 3D cursor is a separate, non-interactive image.
 */
export const StartButton = forwardRef<HTMLButtonElement, Props>(function StartButton({ onStart }, ref) {
  const { button, cursor } = LAYOUT;
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="start-btn"
        style={{ left: button.left, top: button.top, width: button.width, height: button.height }}
        onClick={onStart}
      >
        <span className="start-btn__label">Start Challenge</span>
      </button>
      <img
        className="start-cursor"
        src={`${import.meta.env.BASE_URL}assets/cursor.webp`}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={
          {
            left: cursor.left,
            top: cursor.top,
            width: cursor.size,
            height: cursor.size,
            '--cursor-rotate': `${cursor.rotate}deg`,
          } as React.CSSProperties
        }
      />
    </>
  );
});
