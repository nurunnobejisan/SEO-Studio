import React from 'react';
import {Composition, registerRoot} from 'remotion';

const Test: React.FC = () => <div style={{color: 'white', fontSize: 80}}>hello</div>;

const DebugRoot: React.FC = () => (
  <Composition id="Test" component={Test} durationInFrames={30} fps={30} width={1080} height={1350} />
);

registerRoot(DebugRoot);
