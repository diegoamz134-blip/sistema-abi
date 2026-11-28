// The browser bundle avoids Node worker_threads in Next's client SSR compilation.
declare module 'jspdf/dist/jspdf.umd.js' {
  export { jsPDF } from 'jspdf';
}
