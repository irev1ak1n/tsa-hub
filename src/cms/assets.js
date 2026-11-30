// Bundled images that content may refer to. A build gives each file a new
// address, so stored content names them ("asset:instagram") instead.
import instagram from '../assets/img/social-media/instagram.png';
import facebook from '../assets/img/social-media/facebook.png';
import store from '../assets/img/store.png';
import leadership from '../assets/img/tsa-leadership.png';

export const BUNDLED_ASSETS = { instagram, facebook, store, leadership };

const byUrl = new Map(Object.entries(BUNDLED_ASSETS).map(([name, url]) => [url, `asset:${name}`]));

export const toAssetRef = (value) => byUrl.get(value) || value;
export const fromAssetRef = (value) => (typeof value === 'string' && value.startsWith('asset:') ? BUNDLED_ASSETS[value.slice(6)] || '' : value);
