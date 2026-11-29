import React, {type RefObject, useLayoutEffect} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {CAPTION_ZONE_HEIGHT, CAPTION_ZONE_HEIGHT_SQUARE} from '../scenes';
import {SAFE} from '../theme';

/**
 * Dev-only layout guard. Every element marked `data-audit="name"` must stay
 * inside the 64px safe area and out of the fixed caption strip.
 * It is a no-op in production renders (NODE_ENV === 'production').
 */
export const LayoutAudit: React.FC<{rootRef: RefObject<HTMLDivElement>}> = ({rootRef}) => {
  console.error('AUDIT_RENDER');
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();

  useLayoutEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    const root = rootRef.current;
    console.log('AUDIT_EFFECT root?', Boolean(root));
    if (!root) return;

    const rootRect = root.getBoundingClientRect();
    console.log('AUDIT_EFFECT width', rootRect.width);
    if (!rootRect.width) return;
    const scale = rootRect.width / width;
    const captionTop = height - (height > 1200 ? CAPTION_ZONE_HEIGHT : CAPTION_ZONE_HEIGHT_SQUARE);
    const warnings: string[] = [];

    root.querySelectorAll<HTMLElement>('[data-audit]').forEach((element) => {
      const rect = element.getBoundingClientRect();
      const x = (rect.left - rootRect.left) / scale;
      const y = (rect.top - rootRect.top) / scale;
      const w = rect.width / scale;
      const h = rect.height / scale;
      const label = element.getAttribute('data-audit') ?? 'element';
      const isCaption = label === 'caption';

      if (x < SAFE - 1 || y < SAFE - 1 || x + w > width - SAFE + 1 || y + h > height - SAFE + 1) {
        warnings.push(
          `[layout-audit] frame ${frame}: "${label}" outside safe area ` +
            `(${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)})`,
        );
      }
      if (!isCaption && y + h > captionTop + 1) {
        warnings.push(
          `[layout-audit] frame ${frame}: "${label}" intersects caption zone ` +
            `(bottom ${Math.round(y + h)} > ${captionTop})`,
        );
      }
    });

    console.log('AUDIT_EFFECT warnings', warnings.length);
    for (const warning of [...new Set(warnings)]) console.warn(warning);
  }, [frame, height, rootRef, width]);

  return null;
};
