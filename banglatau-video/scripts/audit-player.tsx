/* Dev-only harness for `scripts/audit-layout.mjs`. Not part of the render. */
import React, {createRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Player, type PlayerRef} from '@remotion/player';
import {Main} from '../src/Root';
import {DURATION_FRAMES, FPS} from '../src/scenes';

const ref = createRef<PlayerRef>();
createRoot(document.getElementById('player') as HTMLDivElement).render(
  <Player
    ref={ref}
    component={Main}
    durationInFrames={DURATION_FRAMES}
    fps={FPS}
    compositionWidth={1080}
    compositionHeight={1350}
    style={{width: 1080, height: 1350}}
    controls={false}
    loop={false}
    autoPlay={false}
  />,
);

(window as unknown as {__seek: (frame: number) => void}).__seek = (frame: number) =>
  ref.current?.seekTo(frame);
