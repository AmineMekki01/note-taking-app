// Serves ./dist (expo export --platform web) with no extra dependency.
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../../dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon' };

http
  .createServer((req, res) => {
    const file = path.join(root, path.normalize(decodeURIComponent(req.url.split('?')[0])));
    // SPA fallback to index.html; reject paths escaping dist.
    const target = file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(root, 'index.html');
    res.setHeader('Content-Type', types[path.extname(target)] || 'application/octet-stream');
    fs.createReadStream(target).pipe(res);
  })
  .listen(process.env.PORT || 4100);
