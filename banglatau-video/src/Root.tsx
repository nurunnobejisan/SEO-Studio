import React from 'react';
import {AbsoluteFill, Audio, Composition, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {Captions} from './Captions';
import {GlobalFrameContext} from './GlobalFrame';
import {HAS_MUSIC} from './musicFlag';
import {getMusicVolume} from './music';
import {S0} from './scenes/S0Hook';
import {S1} from './scenes/S1HumanProblem';
import {S2} from './scenes/S2Gap';
import {S3} from './scenes/S3Intro';
import {S4} from './scenes/S4HowItWorks';
import {S5} from './scenes/S5World';
import {S6} from './scenes/S6Proof';
import {S7} from './scenes/S7Invitation';
import {S8} from './scenes/S8Closing';
import {COLORS} from './theme';
import {DURATION_FRAMES, FPS, SCENES, secondsToFrames} from './timing';

const SCENE_COMPONENTS: Record<string, React.ComponentType> = {
  S0,
  S1,
  S2,
  S3,
  S4,
  S5,
  S6,
  S7,
  S8,
};

const Main: React.FC = () => {
  const frame = useCurrentFrame();

  return (
    <GlobalFrameContext.Provider value={frame}>
      <AbsoluteFill style={{backgroundColor: COLORS.night}}>
        <Audio src={staticFile('voice-clean.m4a')} />
        {HAS_MUSIC ? (
          <Audio src={staticFile('music.mp3')} volume={(f) => getMusicVolume(f)} />
        ) : null}
        {SCENES.map((scene) => {
          const Component = SCENE_COMPONENTS[scene.id];
          const from = secondsToFrames(scene.from);
          const durationInFrames = secondsToFrames(scene.to) - from;
          return (
            <Sequence key={scene.id} from={from} durationInFrames={durationInFrames}>
              <Component />
            </Sequence>
          );
        })}
        <Captions />
      </AbsoluteFill>
    </GlobalFrameContext.Provider>
  );
};

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="BanglaTauLinkedIn"
      component={Main}
      durationInFrames={DURATION_FRAMES}
      fps={FPS}
      width={1080}
      height={1350}
    />
    <Composition
      id="BanglaTauSquare"
      component={Main}
      durationInFrames={DURATION_FRAMES}
      fps={FPS}
      width={1080}
      height={1080}
    />
  </>
);
