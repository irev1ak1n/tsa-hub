// Builds the icons and the splash sources.
// Run `npm run native:assets` to regenerate them, then the iOS asset set.
import sharp from 'sharp';

const ICON_SRC = 'src/assets/img/tsa-new-icon.png';
const SPLASH_SRC = 'src/assets/img/icon.png';
const WHITE = { r: 255, g: 255, b: 255 };
const BG = { r: 5, g: 5, b: 8 };

// The artwork is wide, so it is trimmed to its edges and centred on a white
// square, never stretched or cropped. `fill` is the share of the width it uses.
const trimmed = await sharp(ICON_SRC).trim({ threshold: 20 }).toBuffer();
async function squareIcon(size, fill, file) {
    const art = await sharp(trimmed).resize({ width: Math.round(size * fill) }).toBuffer();
    await sharp({ create: { width: size, height: size, channels: 3, background: WHITE } })
        .composite([{ input: art, gravity: 'center' }])
        .removeAlpha()
        .png()
        .toFile(file);
}

// App Store icon (opaque, with room for the rounded corners), then the website
// icons, which use more of the square so they stay readable when tiny.
await squareIcon(1024, 0.92, 'resources/icon.png');
await squareIcon(64, 0.98, 'src/assets/img/favicon.png');
await squareIcon(180, 0.92, 'src/assets/img/apple-touch-icon.png');

const logo = await sharp(SPLASH_SRC).resize(1000, 1000).toBuffer();
await sharp({ create: { width: 2732, height: 2732, channels: 3, background: BG } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile('resources/splash.png');
await sharp('resources/splash.png').toFile('resources/splash-dark.png');
console.log('resources/ and website icons written');
