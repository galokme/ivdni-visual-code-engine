// Shared by the Node validator and the inspector's lazy list of local overrides.
export const properties = new Set(
  `
  color background background-color background-image background-size background-position background-repeat
  padding padding-top padding-left padding-right padding-bottom margin margin-top margin-left margin-right margin-bottom
  gap row-gap column-gap font-family font-size font-weight font-style line-height letter-spacing text-align
  text-decoration text-transform white-space word-spacing text-shadow
  border border-top border-bottom border-left border-right border-radius border-color border-width border-style
  border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius
  outline outline-offset box-shadow box-sizing width height min-width max-width min-height max-height aspect-ratio
  opacity display visibility overflow overflow-x overflow-y position top left right bottom inset z-index
  justify-content justify-items justify-self align-items align-content align-self flex flex-grow flex-shrink
  flex-basis flex-direction flex-wrap order grid-template-columns grid-template-rows grid-auto-flow
  grid-column grid-row grid-column-start grid-column-end grid-row-start grid-row-end object-fit object-position
  transform transform-origin translate rotate scale filter cursor fill stroke
`
    .trim()
    .split(/\s+/),
);
