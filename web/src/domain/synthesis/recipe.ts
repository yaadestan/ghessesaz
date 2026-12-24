import type { Samples } from '../audio/signal'
import { compose, type Piece } from './composer'
import { foley, type Foley } from './foley'

/** What the program itself can make, without a model and without a network. The same recipe gives the same sound. */
export type Recipe = Piece | { foley: Foley; seconds: number; seed: number }

export const follow = (recipe: Recipe): Samples => ('foley' in recipe ? foley(recipe.foley, recipe.seconds, recipe.seed) : compose(recipe))

const SCHEME = 'recipe:'
/** A recipe as an address, so that a sound of the library can be made when it is wanted, like a file that is fetched. */
export const addressOf = (recipe: Recipe) => SCHEME + JSON.stringify(recipe)
export const recipeAt = (address: string) => (address.startsWith(SCHEME) ? (JSON.parse(address.slice(SCHEME.length)) as Recipe) : undefined)
