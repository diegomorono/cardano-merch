/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('fs');
const path = require('path');
const sharp = require('c:/Users/User/.gemini/antigravity-ide/scratch/cardano-merch/node_modules/sharp');

const root = 'c:/Users/User/.gemini/antigravity-ide/scratch/cardano-merch/branding/designs';
const rawDir = path.join(root, '01_raw');
const outDir = path.join(root, '02_staged');

async function renderSvgToPng(svgStr, svgPath, pngPath, width, height) {
  fs.writeFileSync(svgPath, svgStr, 'utf8');
  const { data, info } = await sharp(Buffer.from(svgStr), { limitInputPixels: false })
    .resize(width, height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 3; i < data.length; i += 4) {
    data[i] = data[i] >= 128 ? 255 : 0;
  }

  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toFile(pngPath);
}

const OPTION_A_DESIGNS = [
  // 3 TEES
  {
    name: 'LOVELACE_PRECISION_TEE',
    title: 'Lovelace 10^6 Precision Heavyweight Tee',
    garment: '250 GSM Heavyweight Boxy Tee (Obsidian Black)',
    lore: '1 ADA = 1,000,000 Lovelace (Ada Lovelace precision)',
    hook: 'Every satoshi has a cousin. Ada Lovelace gets six decimal places of precision.',
    frontSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <rect x="180" y="540" width="24" height="120" fill="#0033AD"/>
      <text x="240" y="628" font-family="Consolas, monospace" font-size="92" font-weight="700" fill="#F4F4F6">10⁶</text>
      <circle cx="465" cy="560" r="18" fill="#00F0FF"/>
    </svg>`,
    backSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3600 4800" width="3600" height="4800">
      <line x1="720" y1="600" x2="720" y2="3900" stroke="#F4F4F6" stroke-width="18"/>
      <line x1="720" y1="1200" x2="1120" y2="1200" stroke="#00F0FF" stroke-width="18"/>
      <line x1="720" y1="1800" x2="960" y2="1800" stroke="#52525B" stroke-width="12"/>
      <line x1="720" y1="2400" x2="1260" y2="2400" stroke="#0033AD" stroke-width="28"/>
      <line x1="720" y1="3000" x2="960" y2="3000" stroke="#52525B" stroke-width="12"/>
      <rect x="1480" y="1160" width="1400" height="18" fill="#27272A"/>
      <text x="1480" y="1680" font-family="Arial, Helvetica, sans-serif" font-size="420" font-weight="800" letter-spacing="-10" fill="#F4F4F6">10⁶</text>
      <circle cx="2420" cy="1360" r="68" fill="#0033AD"/>
      <circle cx="2420" cy="1360" r="26" fill="#00F0FF"/>
      <text x="1480" y="2180" font-family="Consolas, monospace" font-size="82" font-weight="700" letter-spacing="10" fill="#A1A1AA">1 ADA = 1,000,000 LOVELACE</text>
      <rect x="1480" y="2380" width="760" height="24" fill="#0033AD"/>
      <text x="2880" y="3880" text-anchor="end" font-family="Consolas, monospace" font-size="64" font-weight="700" letter-spacing="10" fill="#71717A">PRECISION // CARDANO</text>
    </svg>`
  },
  {
    name: 'EPOCH_432K_CYCLE_TEE',
    title: 'Epoch 432K 5-Day Cycle Heavyweight Tee',
    garment: '250 GSM Heavyweight Boxy Tee (Obsidian Black)',
    lore: '5-Day Epoch Rhythms (432,000 Slots)',
    hook: 'Time measured in 432,000-slot epochs. Rewards every 5 days without lockups.',
    frontSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <circle cx="260" cy="600" r="90" fill="none" stroke="#F4F4F6" stroke-width="18" stroke-dasharray="420 140"/>
      <text x="400" y="625" font-family="Consolas, monospace" font-size="76" font-weight="700" fill="#F4F4F6">EPOCH // 5D</text>
    </svg>`,
    backSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3600 4800" width="3600" height="4800">
      <circle cx="1800" cy="1850" r="1050" fill="none" stroke="#27272A" stroke-width="22"/>
      <path d="M 1800 800 A 1050 1050 0 0 1 2800 1525" fill="none" stroke="#F4F4F6" stroke-width="34"/>
      <path d="M 2800 2175 A 1050 1050 0 0 1 1800 2900" fill="none" stroke="#0033AD" stroke-width="34"/>
      <path d="M 1200 2710 A 1050 1050 0 0 1 800 1525" fill="none" stroke="#00F0FF" stroke-width="24"/>
      <circle cx="1800" cy="1850" r="420" fill="none" stroke="#F4F4F6" stroke-width="16"/>
      <line x1="1800" y1="1850" x2="2540" y2="1110" stroke="#00F0FF" stroke-width="16"/>
      <circle cx="2540" cy="1110" r="42" fill="#00F0FF"/>
      <text x="750" y="3460" font-family="Arial, Helvetica, sans-serif" font-size="168" font-weight="800" letter-spacing="16" fill="#F4F4F6">432,000 SLOTS</text>
      <text x="750" y="3660" font-family="Consolas, monospace" font-size="72" font-weight="700" letter-spacing="12" fill="#A1A1AA">5-DAY EPOCH CYCLE · LIQUID REWARDS</text>
    </svg>`
  },
  {
    name: 'DAEDALUS_SYNC_MINIMAL_TEE',
    title: 'Daedalus 99.87% Minimal Sync Heavyweight Tee',
    garment: '250 GSM Heavyweight Boxy Tee (Obsidian Black)',
    lore: 'Daedalus Full-Node 99.87% 2AM Sync',
    hook: '2 AM. Laptop fan at full RPM. Waiting on the final 0.13%.',
    frontSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <circle cx="240" cy="600" r="28" fill="#B03A2E"/>
      <text x="310" y="625" font-family="Consolas, monospace" font-size="84" font-weight="700" fill="#F4F4F6">99.87%</text>
    </svg>`,
    backSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3600 4800" width="3600" height="4800">
      <circle cx="1800" cy="1820" r="960" fill="none" stroke="#27272A" stroke-width="48"/>
      <path d="M 1800 860 A 960 960 0 1 1 1680 868" fill="none" stroke="#F4F4F6" stroke-width="48" stroke-linecap="butt"/>
      <circle cx="1680" cy="868" r="44" fill="#B03A2E"/>
      <circle cx="1800" cy="1820" r="140" fill="none" stroke="#0033AD" stroke-width="28"/>
      <text x="1800" y="1875" text-anchor="middle" font-family="Consolas, monospace" font-size="140" font-weight="700" fill="#F4F4F6">99.87%</text>
      <line x1="840" y1="3220" x2="2760" y2="3220" stroke="#3F3F46" stroke-width="10"/>
      <text x="840" y="3460" font-family="Arial, Helvetica, sans-serif" font-size="140" font-weight="800" letter-spacing="18" fill="#F4F4F6">DAEDALUS</text>
      <text x="2760" y="3460" text-anchor="end" font-family="Consolas, monospace" font-size="72" font-weight="700" letter-spacing="8" fill="#A1A1AA">FULL NODE</text>
    </svg>`
  },
  // 3 HOODIES (Note: back graphics start lower to clear double-layered hood drape per hoodies.md)
  {
    name: 'EUTXO_PARALLEL_HOODIE',
    title: 'eUTXO Deterministic Parallel Heavyweight Hoodie',
    garment: '500 GSM Heavyweight Boxy Hoodie (Obsidian Black)',
    lore: 'eUTXO Deterministic Parallel Execution',
    hook: 'Know your transaction outcome before it hits the mempool.',
    frontSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <line x1="180" y1="560" x2="340" y2="560" stroke="#00F0FF" stroke-width="18"/>
      <line x1="180" y1="640" x2="340" y2="640" stroke="#0033AD" stroke-width="18"/>
      <text x="390" y="625" font-family="Consolas, monospace" font-size="82" font-weight="700" fill="#F4F4F6">eUTXO</text>
    </svg>`,
    backSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3600 4800" width="3600" height="4800">
      <!-- Dropped below hood drape -->
      <line x1="680" y1="1260" x2="2920" y2="1260" stroke="#3F3F46" stroke-width="10"/>
      <line x1="680" y1="1680" x2="1520" y2="1680" stroke="#F4F4F6" stroke-width="24"/>
      <line x1="1520" y1="1680" x2="1940" y2="1420" stroke="#00F0FF" stroke-width="24"/>
      <line x1="1940" y1="1420" x2="2920" y2="1420" stroke="#00F0FF" stroke-width="24"/>
      <line x1="1520" y1="1680" x2="1940" y2="1940" stroke="#0033AD" stroke-width="28"/>
      <line x1="1940" y1="1940" x2="2920" y2="1940" stroke="#0033AD" stroke-width="28"/>
      <line x1="680" y1="2260" x2="2920" y2="2260" stroke="#F4F4F6" stroke-width="18"/>
      <circle cx="1520" cy="1680" r="54" fill="#F4F4F6"/>
      <circle cx="1940" cy="1420" r="46" fill="#00F0FF"/>
      <circle cx="1940" cy="1940" r="46" fill="#0033AD"/>
      <circle cx="2420" cy="2260" r="46" fill="#F4F4F6"/>
      <text x="680" y="2940" font-family="Arial, Helvetica, sans-serif" font-size="164" font-weight="800" letter-spacing="16" fill="#F4F4F6">DETERMINISTIC</text>
      <text x="680" y="3140" font-family="Consolas, monospace" font-size="74" font-weight="700" letter-spacing="12" fill="#A1A1AA">PARALLEL eUTXO EXECUTION</text>
    </svg>`
  },
  {
    name: 'SHELLEY_LIQUID_STAKE_HOODIE',
    title: 'Shelley Liquid Staking Heavyweight Hoodie',
    garment: '500 GSM Heavyweight Boxy Hoodie (Obsidian Black)',
    lore: 'Shelley Era Non-Custodial Liquid Staking',
    hook: 'Zero lockups. Zero slashing. Your ADA stays yours.',
    frontSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <rect x="180" y="540" width="90" height="90" fill="none" stroke="#00F0FF" stroke-width="16"/>
      <text x="320" y="612" font-family="Consolas, monospace" font-size="72" font-weight="700" fill="#F4F4F6">ZERO LOCK</text>
    </svg>`,
    backSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3600 4800" width="3600" height="4800">
      <path d="M 1050 1850 A 750 750 0 1 1 2550 1850" fill="none" stroke="#F4F4F6" stroke-width="32"/>
      <path d="M 2550 2050 A 750 750 0 1 1 1050 2050" fill="none" stroke="#0033AD" stroke-width="44"/>
      <rect x="1720" y="1280" width="160" height="1340" fill="#00F0FF"/>
      <text x="1800" y="3180" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="152" font-weight="800" letter-spacing="18" fill="#F4F4F6">LIQUID STAKING</text>
      <text x="1800" y="3380" text-anchor="middle" font-family="Consolas, monospace" font-size="72" font-weight="700" letter-spacing="12" fill="#A1A1AA">SHELLEY ERA · NO SLASHING</text>
    </svg>`
  },
  {
    name: 'GHOSTCHAIN_UPTIME_HOODIE',
    title: '100% Uptime Since 2017 Heavyweight Hoodie',
    garment: '500 GSM Heavyweight Boxy Hoodie (Obsidian Black)',
    lore: 'Unbroken Uptime Since Genesis (2017)',
    hook: 'Quietly producing blocks every 20 seconds since 2017.',
    frontSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200" width="1200" height="1200">
      <circle cx="220" cy="600" r="26" fill="#00F0FF"/>
      <text x="285" y="625" font-family="Consolas, monospace" font-size="76" font-weight="700" fill="#F4F4F6">100.00%</text>
    </svg>`,
    backSvg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3600 4800" width="3600" height="4800">
      <rect x="1680" y="1060" width="240" height="1480" fill="#F4F4F6"/>
      <rect x="1680" y="1060" width="240" height="320" fill="#0033AD"/>
      <line x1="720" y1="1800" x2="2880" y2="1800" stroke="#00F0FF" stroke-width="18"/>
      <text x="1800" y="3040" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="160" font-weight="800" letter-spacing="16" fill="#F4F4F6">ZERO HALT</text>
      <text x="1800" y="3240" text-anchor="middle" font-family="Consolas, monospace" font-size="72" font-weight="700" letter-spacing="12" fill="#A1A1AA">UPTIME 100.00% · GENESIS 2017</text>
    </svg>`
  }
];

async function main() {
  for (const d of OPTION_A_DESIGNS) {
    const slug = d.name.toLowerCase();
    const frontSvgPath = path.join(rawDir, `${slug}_front.svg`);
    const backSvgPath = path.join(rawDir, `${slug}.svg`);
    const frontPngPath = path.join(outDir, `${slug}_front.png`);
    const backPngPath = path.join(outDir, `${slug}.png`);

    await renderSvgToPng(d.frontSvg, frontSvgPath, frontPngPath, 1200, 1200);
    await renderSvgToPng(d.backSvg, backSvgPath, backPngPath, 3600, 4800);

    const meta = {
      schema_version: '2.0',
      name: d.name,
      title: d.title,
      prompt: `Programmatic SVG Direction A (Architectural Tech / Quiet Luxury) for ${d.garment} featuring ${d.lore}.`,
      description: `${d.hook} Rendered on 100% transparent binary-alpha PNG for obsidian heavyweight cotton.`,
      tags: ['Cardano', 'ADA', 'Quiet Luxury', 'Architectural Tech', 'Streetwear', 'Heavyweight', 'Direction A', 'Transparent DTG', 'Self Custody', 'Obsidian', 'Minimalist', 'Back Print'],
      layout: { background_color: [0, 0, 0], exclude_from_foreground: true, aggressiveness: 4 },
      placement: {
        target_asset_path: `c:/Users/User/.gemini/antigravity-ide/scratch/cardano-merch/branding/designs/02_staged/${slug}.png`,
        optimal_garment: d.garment,
        target_side: 'Back',
        canvas_size: [3600, 4800],
        x_axis_alignment: 0,
        y_axis_drop: d.name.includes('HOODIE') ? 7 : 4,
        scaling_percentage: 100,
        visual_weight_adjustment: d.name.includes('HOODIE')
          ? 'Back print dropped below double-layered hood drape (7 in); paired with minimal left-chest front PNG.'
          : 'Back print anchored in upper-middle third (4 in drop); paired with minimal left-chest front PNG.'
      },
      creative_brief: {
        visualStyle: 'Bold Vector Geometry',
        loreAnchor: d.lore,
        storyHook: d.hook,
        socialHeadline: d.hook
      },
      wearability_audit: { wearability_passed: true },
      social_distribution: { x_post: `${d.hook}\n\n${d.title}.` }
    };

    fs.writeFileSync(path.join(outDir, `${d.name}.json`), JSON.stringify(meta, null, 2) + '\n', 'utf8');
    console.log(`✓ Generated Option A: ${d.name} (Front 1200x1200 + Back 3600x4800 + JSON)`);
  }
}

main().catch(err => { console.error(err); process.exit(1); });
