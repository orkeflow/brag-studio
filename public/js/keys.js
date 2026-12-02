// Enter inside a text field would submit the whole form and start a paid video job.
export function blocksImplicitSubmit({ key, target }) {
  return key === 'Enter' && target?.tagName === 'INPUT';
}
