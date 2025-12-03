#!/usr/bin/env node

import fs from 'fs';
import { Transformer } from 'markmap-lib';
import puppeteer from 'puppeteer';

async function main() {
    const args = process.argv.slice(2);
    if (args.length === 0) {
        console.error('Usage: node mmw-cli.mjs <input-file> [output-file]');
        process.exit(1);
    }

    const inputFile = args[0];
    const outputFile = args[1];

    let markdown = fs.readFileSync(inputFile, 'utf-8');

    if (!markdown.startsWith('---')) {
        markdown = '---\nmarkmap:\n  maxWidth: 500\n---\n\n' + markdown;
    }

    const transformer = new Transformer();
    const { root, features } = transformer.transform(markdown);

    // We include markmap-autoloader to handle features like MathJax/Prism automatically.
    const html = `
<!DOCTYPE html>
<html>
<head>
<style>
.markmap {
    font-family: "Open Sans", sans-serif;
    width: 100%;
    height: 100vh;
}
</style>
<script src="https://cdn.jsdelivr.net/npm/d3@7.9.0/dist/d3.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/markmap-view@0.18.12/dist/browser/index.js"></script>
<script src="https://cdn.jsdelivr.net/npm/markmap-autoloader@0.18.12/dist/index.js"></script>
</head>
<body>
<svg id="mindmap"></svg>
<script>
    function checkLibraries() {
        if (window.d3 && window.markmap) {
            startRender();
        } else {
            setTimeout(checkLibraries, 50);
        }
    }

    function startRender() {
        const { Markmap } = window.markmap;
        const root = ${JSON.stringify(root)};
        const svg = document.querySelector('#mindmap');
        const mm = Markmap.create(svg, {
            autoFit: true,
            duration: 0,
            maxWidth: 550,
        }, root);

        // Ensure initial render is complete
        mm.fit();

        // Wait a bit for layout and transitions
        requestAnimationFrame(() => {
             requestAnimationFrame(() => {
                 window.markmapLoaded = true;
             });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', checkLibraries);
    } else {
        checkLibraries();
    }
</script>
</body>
</html>
    `;

    const browser = await puppeteer.launch({
        headless: "new",
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    const page = await browser.newPage();

    // page.on('console', msg => console.log('PAGE LOG:', msg.text()));

    await page.setContent(html, { waitUntil: 'networkidle0' });

    try {
        await page.waitForFunction('window.markmapLoaded === true', { timeout: 30000 });
    } catch (e) {
        console.error("Timed out waiting for markmap to load.");
        await browser.close();
        process.exit(1);
    }

    // Wait a bit more for layout stability
    await new Promise(r => setTimeout(r, 1000));

    const svgContent = await page.evaluate(() => {
        const svg = document.querySelector('#mindmap');
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const bbox = svg.getBBox();

        if (bbox.width && bbox.height) {
            svg.setAttribute('viewBox', `${bbox.x - 5} ${bbox.y - 5} ${bbox.width + 10} ${bbox.height + 10}`);
            svg.setAttribute('width', Math.ceil(bbox.width + 10));
            svg.setAttribute('height', Math.ceil(bbox.height + 10));
        }

        return svg.outerHTML;
    });

    await browser.close();

    if (outputFile) {
        fs.writeFileSync(outputFile, svgContent);
        console.log(`SVG written to ${outputFile}`);
    } else {
        console.log(svgContent);
    }
}

main().catch(console.error);
