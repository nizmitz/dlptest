// Module types for the wrangler `rules` in wrangler.jsonc.
declare module '*.html' {
  const text: string;
  export default text;
}
declare module '*.bin' {
  const data: ArrayBuffer;
  export default data;
}
declare module '*.pdf' {
  const data: ArrayBuffer;
  export default data;
}
declare module '*.txt' {
  const data: ArrayBuffer;
  export default data;
}
declare module '*.csv' {
  const data: ArrayBuffer;
  export default data;
}
declare module '*.zip' {
  const data: ArrayBuffer;
  export default data;
}
