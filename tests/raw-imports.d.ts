/** Vite ?raw import: file content as a string (seed SQL in tests). */
declare module "*.sql?raw" {
  const text: string;
  export default text;
}
