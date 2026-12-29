// Static legal and info pages: 2257, DMCA, terms, privacy, contact.

import { h, setMeta } from '../dom.js';

const CONTACT = 'records@onyx.example';
const MAIL_DMCA = 'dmca@onyx.example';

const PAGES = {
  '2257': {
    title: '18 U.S.C. § 2257 Statement — ONYX',
    heading: '18 U.S.C. § 2257 Statement',
    lede: 'ONYX indexes and streams full-length adult scenes from third-party free hosts. Every performer you see is an adult, 18 years or older.',
    blocks: [
      ['h2', 'Statement'],
      ['p', 'All visual depictions of actual sexually explicit conduct appearing on ONYX were produced by their respective producers, who maintain the records required by 18 U.S.C. § 2257 and 28 C.F.R. § 75. ONYX is an index: it does not produce the scenes it lists, and every watch page credits and links the free source page that hosts the stream.'],
      ['h2', 'Records custodian'],
      ['p', `ONYX Media — Custodian of Records — ${CONTACT}`],
      ['h2', 'Age statement'],
      ['p', 'All performers depicted on this site are adults who were 18 years of age or older at the time of production. Scenes that cannot be attributed to a verified adult performer are left out of the catalogue.'],
      ['h2', 'Contact'],
      ['p', `For records questions write to ${CONTACT}.`],
    ],
  },
  dmca: {
    title: 'DMCA — ONYX',
    heading: 'DMCA Policy',
    lede: 'ONYX respects copyright. If a scene streamed through ONYX infringes your rights, send a notice and it is handled.',
    blocks: [
      ['h2', 'Designated agent'],
      ['p', `DMCA Agent, ONYX Media — ${MAIL_DMCA}`],
      ['h2', 'What a notice needs'],
      ['p', '1. Identification of the copyrighted work you say is infringed.'],
      ['p', '2. The exact ONYX watch page URL (and the source page if you know it).'],
      ['p', '3. Your name, address, telephone number and email address.'],
      ['p', '4. A statement that you have a good-faith belief the use is not authorised by the copyright owner, its agent or the law.'],
      ['p', '5. A statement, under penalty of perjury, that the information in the notice is accurate and that you are the owner or authorised to act for the owner.'],
      ['p', '6. Your physical or electronic signature.'],
      ['h2', 'Counter-notice'],
      ['p', 'If your scene was removed by mistake or misidentification you may send a counter-notice to the same address; the matching link is restored unless the original claimant files a court action.'],
      ['h2', 'Takedown'],
      ['p', 'Valid notices are processed promptly and the matching stream link is removed from the index.'],
    ],
  },
  terms: {
    title: 'Terms — ONYX',
    heading: 'Terms of Use',
    lede: 'By using ONYX you agree to these terms. They are short on purpose.',
    blocks: [
      ['h2', 'Adults only'],
      ['p', 'ONYX is an 18+ site. By entering you confirm that you are at least 18 years old and that viewing adult material is legal where you live.'],
      ['h2', 'What ONYX is'],
      ['p', 'ONYX is an index of full-length adult scenes. Each film is streamed from a free third-party host and the watch page credits and links the source page. ONYX does not claim ownership of the scenes it lists.'],
      ['h2', 'No warranty'],
      ['p', 'The site and the catalogue are provided “as is”, without warranty of any kind. Streams depend on third-party hosts that ONYX does not control and that may change or disappear.'],
      ['h2', 'Acceptable use'],
      ['p', 'Do not use ONYX to break the law, to interfere with the service, or to scrape it at a rate that harms the site or its hosts.'],
      ['h2', 'Intellectual property'],
      ['p', 'The ONYX name, design and code are ONYX Media’s. Scenes, titles and thumbnails belong to their respective owners.'],
      ['h2', 'Changes'],
      ['p', 'These terms may be updated; the version published here is the one in force.'],
    ],
  },
  privacy: {
    title: 'Privacy — ONYX',
    heading: 'Privacy',
    lede: 'ONYX has no accounts and no tracking cookies. Your favorites and history stay on this device.',
    blocks: [
      ['h2', 'On your device'],
      ['p', 'Favorites, watch progress and the age-gate flag are kept in localStorage on your device. They are never sent to ONYX. Clearing your browser data clears them.'],
      ['h2', 'What the server sees'],
      ['p', 'Standard request logs (IP address, user agent, path, time) for operations, security and rate limiting. No profiles are built from them.'],
      ['h2', 'Third-party hosts'],
      ['p', 'When you press play, the stream is proxied from a free third-party host. That host sees server-side requests; your browser talks to the ONYX server, not to the host directly.'],
      ['h2', 'Analytics'],
      ['p', 'None. No third-party scripts, no pixels, no ad networks.'],
      ['h2', 'Contact'],
      ['p', `Privacy questions: ${CONTACT}.`],
    ],
  },
  contact: {
    title: 'Contact — ONYX',
    heading: 'Contact',
    lede: 'Say something.',
    blocks: [
      ['h2', 'Records & legal'],
      ['p', `${CONTACT}`],
      ['h2', 'DMCA'],
      ['p', `${MAIL_DMCA}`],
      ['h2', 'Broken stream'],
      ['p', 'Use the “Report a broken stream” button on any watch page — it lands straight in the queue.'],
    ],
  },
};

export default function legalView(root, ctx) {
  const key = ctx.params[0];
  const page = PAGES[key] || PAGES.contact;
  document.title = page.title;
  setMeta({ title: page.title, description: page.lede, canonical: location.href });
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  const article = h('article', { class: 'legal' }, h('h1', null, page.heading), h('p', { class: 'lede' }, page.lede));
  for (const [tag, text] of page.blocks) article.appendChild(h(tag, null, text));
  wrap.appendChild(article);
}
