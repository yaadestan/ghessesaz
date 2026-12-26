/** How much a story rests: as the model read it, less than is usual, as people do, or more. */
export const REST_STYLES = ['none', 'few', 'natural', 'many'] as const
export type RestStyle = (typeof REST_STYLES)[number]
