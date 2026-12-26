/** Enter in a field would press the first button of its form, also one that costs credit or closes the dialog. In a form with this it only finishes the field. */
export function keepEnter(event: KeyboardEvent) {
  if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement) || event.target.type === 'file') return
  event.preventDefault()
  event.target.dispatchEvent(new Event('change', { bubbles: true }))
}
