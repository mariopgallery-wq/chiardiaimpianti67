/* Print a detached copy of the complete declaration instead of the scaled editor preview.
   This avoids Safari/iOS clipping the nested scroll viewport or suppressing its pages. */
@media print {
  @page declarationPage { size: A4 portrait; margin: 0; }

  body.print-declaration-only > #root {
    display: none !important;
  }

  body.print-declaration-only > #declaration-print-document {
    display: block !important;
    position: static !important;
    box-sizing: border-box !important;
    width: 210mm !important;
    height: auto !important;
    max-width: none !important;
    min-width: 0 !important;
    margin: 0 !important;
    padding: 0 !important;
    overflow: visible !important;
    transform: none !important;
    visibility: visible !important;
  }

  body.print-declaration-only > #declaration-print-document,
  body.print-declaration-only > #declaration-print-document * {
    visibility: visible !important;
  }

  body.print-declaration-only > #declaration-print-document .decl-page {
    display: block !important;
    position: relative !important;
    box-sizing: border-box !important;
    width: 210mm !important;
    height: 297mm !important;
    min-height: 297mm !important;
    margin: 0 !important;
    padding: 9mm 12mm 12mm !important;
    overflow: hidden !important;
    box-shadow: none !important;
    break-inside: avoid !important;
    page-break-inside: avoid !important;
    break-after: page !important;
    page-break-after: always !important;
  }

  body.print-declaration-only > #declaration-print-document .decl-page:last-child {
    break-after: auto !important;
    page-break-after: auto !important;
  }

  /* Do not let print color conversion turn the transparent writing-line gradient black. */
  body.print-declaration-only > #declaration-print-document .decl-fieldline > span {
    background-color: #fff !important;
    background-image: none !important;
    color: #252d35 !important;
    border-bottom: .25mm solid #aeb9c4 !important;
  }

  /* Align the first multiline plant description with its label. */
  body.print-declaration-only > #declaration-print-document .decl-page:first-child > .decl-fieldline:first-of-type {
    align-items: flex-start !important;
  }
}
