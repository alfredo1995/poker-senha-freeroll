const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

(async () => {
    const htmlPath = path.join(__dirname, 'tecnologias.html');
    const pdfPath = path.join(__dirname, 'Tecnologias-do-Projeto-Poker-Senha-Freeroll.pdf');

    const html = fs.readFileSync(htmlPath, 'utf-8');

    const browser = await puppeteer.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0' });

    await page.pdf({
        path: pdfPath,
        format: 'A4',
        printBackground: true,
        margin: { top: '20mm', right: '15mm', bottom: '20mm', left: '15mm' },
        displayHeaderFooter: true,
        footerTemplate: `
            <div style="font-family: 'Inter', sans-serif; font-size: 8pt; color: #6b7280; width: 100%; padding: 0 15mm;">
                <span style="float: left;">Poker Senha Freeroll — Documentação Técnica</span>
                <span style="float: right;">Página <span class="pageNumber"></span> de <span class="totalPages"></span></span>
            </div>
        `
    });

    await browser.close();
    console.log('PDF gerado com sucesso:', pdfPath);
})().catch(err => {
    console.error('Erro ao gerar PDF:', err);
    process.exit(1);
});