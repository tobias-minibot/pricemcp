// domutils 4 dropped the node-type predicates that cheerio 1.2 and css-select 5
// still read from the domutils 3 API. Re-export the patched implementation and
// restore those predicates from domhandler until cheerio publishes its update.
export * from 'domutils-upstream';
export {
  hasChildren,
  isCDATA,
  isComment,
  isDirective,
  isDocument,
  isTag,
  isText,
} from 'domhandler';
