import React from 'react';
import {
  RadicalStoryIllustration,
  type RadicalStoryIllustrationProps,
} from './RadicalStoryIllustration';

export type RadicalStorySceneSvgProps = RadicalStoryIllustrationProps;

/**
 * Legacy compatibility alias — hand-coded SVG scenes have been replaced by
 * lightweight AI-generated WebP storybook illustrations (`RadicalStoryIllustration`).
 */
export const RadicalStorySceneSvg: React.FC<RadicalStorySceneSvgProps> = (props) => (
  <RadicalStoryIllustration {...props} />
);

export default RadicalStorySceneSvg;
