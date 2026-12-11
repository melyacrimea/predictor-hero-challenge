import { useCallback, useEffect, useRef, useState } from 'react';
import { HeroScreen } from './hero/HeroScreen';

/**
 * The superpower-selection modal does not exist in this project yet.
 * `handleStart` is the integration point: replace <SuperpowerModalStub> with
 * the real modal and call `handleClose` when the visitor returns. The attract
 * loop is paused while the modal is open and restarts from 00:15 on return.
 */
export default function App() {
  const [gameOpen, setGameOpen] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);

  const handleStart = useCallback(() => setGameOpen(true), []);
  const handleClose = useCallback(() => {
    setGameOpen(false);
    startRef.current?.focus(); // the button stays mounted, so focus can return immediately
  }, []);

  return (
    <>
      <HeroScreen paused={gameOpen} onStart={handleStart} startButtonRef={startRef} />
      {gameOpen && <SuperpowerModalStub onClose={handleClose} />}
    </>
  );
}

/** Temporary stand-in so the button flow can be verified. Not part of the game scenario. */
function SuperpowerModalStub({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-stub" role="dialog" aria-modal="true" aria-labelledby="modal-stub-title">
      <div className="modal-stub__card">
        <p id="modal-stub-title">Superpower selection</p>
        <small>Placeholder — connect the real modal in App.tsx</small>
        <button ref={closeRef} type="button" onClick={onClose}>
          Back
        </button>
      </div>
    </div>
  );
}
