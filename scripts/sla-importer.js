// ===================================================================
// SLA INDUSTRIES — THREAT IMPORTER for FoundryVTT
// Parses creature tables and imports them directly as Actors
// ===================================================================

// ===================================================================
// BLOCK TEXT PARSER
// ===================================================================
class SLABlockParser {

  static toInt(s, def = 0) {
    s = (s || "").trim().replace(/[+*]/g, "");
    if (!s || s === '—' || s === '-' || s.toUpperCase() === 'NA') return def;
    const n = parseInt(s);
    return isNaN(n) ? def : n;
  }

  // Known stat header keywords
  static STAT_KEYS = new Set([
    'str','dex','know','conc','cha','cool','luck','flow','luck/flow',
    'initiative','hit points','closing','rushing'
  ]);

  // Detect if a line is a stat header (contains only known stat labels)
  static isStatHeader(line) {
    const words = line.trim().split(/\s+/);
    // Multi-word headers like "Hit Points" — join pairs and check
    const tokens = [];
    let i = 0;
    while (i < words.length) {
      if (i + 1 < words.length) {
        const two = (words[i] + ' ' + words[i+1]).toLowerCase();
        if (this.STAT_KEYS.has(two)) { tokens.push(two); i += 2; continue; }
      }
      tokens.push(words[i].toLowerCase());
      i++;
    }
    return tokens.length > 0 && tokens.every(t => this.STAT_KEYS.has(t));
  }

  // Detect if a line is a values row (all tokens are numbers or +number)
  static isValuesRow(line) {
    const parts = line.trim().split(/\s+/);
    return parts.length > 0 && parts.every(p => /^[+\-]?\d+$/.test(p));
  }

  // Parse skills section text: "Detect: 1 Interrogate: 2\nMelee Weapons: 2 Pistol: 1"
  static parseSkillsText(text) {
    const skills = [];
    // Match "Word(s): digit" patterns anywhere in the text
    const re = /([A-Za-z][A-Za-z\s\/\-]*?):\s*(\d+)/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      skills.push({ name: m[1].trim(), rank: parseInt(m[2]) });
    }
    return skills;
  }

  // Split equipment text by comma, respecting parentheses
  static splitEquipment(s) {
    if (!s || !s.trim()) return [];
    const items = [];
    let cur = "", depth = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) {
        if (cur.trim()) items.push(cur.trim());
        cur = ""; continue;
      }
      cur += ch;
    }
    if (cur.trim()) items.push(cur.trim());
    return items;
  }

  // Detect armor in equipment string: (PV: N, Resistance: N)
  static detectArmor(s) {
    const m = (s || "").match(/\(PV:\s*([\d+]+),\s*Resistance:\s*([\w/NA]+)\)/i);
    if (!m) return null;
    const pv = parseInt(m[1]) || 0;
    const res = m[2].toUpperCase() === 'NA' ? 0 : (parseInt(m[2]) || 0);
    return { pv, resist: res };
  }

  // Split raw text into individual NPC blocks (separated by blank lines)
  static splitBlocks(raw) {
    const blocks = [];
    const current = [];
    for (const line of raw.split(/\r?\n/)) {
      if (line.trim() === '') {
        if (current.length > 0) {
          blocks.push([...current]);
          current.length = 0;
        }
      } else {
        current.push(line);
      }
    }
    if (current.length > 0) blocks.push(current);
    return blocks;
  }

  static parseBlock(lines) {
    // First non-empty line is the name
    const name = lines[0].trim();
    if (!name) return null;

    const stats = { str:0, dex:0, know:0, conc:0, cha:0, cool:0, luck:0, init:0, hp:10, closing:1, rushing:2 };

    let section = null; // 'skills' | 'equipment'
    let skillsText = "";
    let equipText = "";

    let i = 1;
    while (i < lines.length) {
      const line = lines[i].trim();

      // Section headers
      if (/^Skills\s*$/i.test(line))     { section = 'skills';    i++; continue; }
      if (/^Equipment\s*$/i.test(line))  { section = 'equipment'; i++; continue; }

      if (section === 'skills') {
        skillsText += ' ' + line;
        i++; continue;
      }
      if (section === 'equipment') {
        equipText += ' ' + line;
        i++; continue;
      }

      // Stat header → read next line as values
      if (this.isStatHeader(line)) {
        const headerTokens = [];
        // Tokenise header preserving two-word keys
        const words = line.trim().split(/\s+/);
        let wi = 0;
        while (wi < words.length) {
          if (wi + 1 < words.length) {
            const two = (words[wi] + ' ' + words[wi+1]).toLowerCase();
            if (this.STAT_KEYS.has(two)) { headerTokens.push(two); wi += 2; continue; }
          }
          headerTokens.push(words[wi].toLowerCase());
          wi++;
        }

        // Next line should be values
        if (i + 1 < lines.length && this.isValuesRow(lines[i+1])) {
          const vals = lines[i+1].trim().split(/\s+/).map(v => this.toInt(v));
          headerTokens.forEach((key, idx) => {
            const v = vals[idx] ?? 0;
            if (key === 'str')        stats.str     = v;
            else if (key === 'dex')   stats.dex     = v;
            else if (key === 'know')  stats.know    = v;
            else if (key === 'conc')  stats.conc    = v;
            else if (key === 'cha')   stats.cha     = v;
            else if (key === 'cool')  stats.cool    = v;
            else if (key === 'luck' || key === 'flow' || key === 'luck/flow') stats.luck = v;
            else if (key === 'initiative')  stats.init    = v;
            else if (key === 'hit points')  stats.hp      = v;
            else if (key === 'closing')     stats.closing = v;
            else if (key === 'rushing')     stats.rushing = v;
          });
          i += 2;
        } else {
          i++;
        }
        continue;
      }

      i++;
    }

    const skills    = this.parseSkillsText(skillsText);
    const equipItems = this.splitEquipment(equipText.trim());
    const armor     = this.detectArmor(equipText);

    return {
      name,
      str: stats.str, dex: stats.dex, know: stats.know, conc: stats.conc,
      cha: stats.cha, cool: stats.cool,
      luck: stats.luck, flux: stats.luck,
      init: stats.init, hp: stats.hp,
      closing: stats.closing, rushing: stats.rushing,
      skills, equipItems,
      armorPV: armor ? armor.pv : 0,
      armorResist: armor ? armor.resist : 0,
      notes: ""
    };
  }

  static parseText(raw) {
    const blocks = this.splitBlocks(raw);
    return blocks.map(b => this.parseBlock(b)).filter(Boolean);
  }
}

// ===================================================================
// ACTOR BUILDER
// ===================================================================
const SKILL_STAT_MAP = {
  'athletics':'dex','climbing':'dex','stealth':'dex','acrobatics':'dex',
  'pistol':'dex','rifle':'dex','support weapons':'dex','throw':'dex',
  'drive':'dex','pilot':'dex','drive (pilot)':'dex','drive civilian':'dex',
  'drive motorcycle':'dex','drive military':'dex',
  'melee weapons':'str','unarmed combat':'str','polearm':'str',
  'intimidate':'cool','intimidation':'cool','leadership':'cool','streetwise':'cool',
  'torture':'cool','seduction':'cha','persuasion':'cha','bribery':'cha',
  'detect':'conc','tracking':'conc','survival':'conc','forensics':'conc',
  'medical':'know','lore':'know','language':'know','appraisal':'know',
  'demolitions':'know','technical':'know','optimise':'know','tactics':'know',
  'interrogate':'know','distort':'conc','blast':'conc',
};

function skillStat(name) {
  const l = name.toLowerCase();
  if (SKILL_STAT_MAP[l]) return SKILL_STAT_MAP[l];
  for (const k in SKILL_STAT_MAP) {
    if (l.startsWith(k)) return SKILL_STAT_MAP[k];
  }
  return 'cool';
}

function randId(n = 16) {
  const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let r = "";
  for (let i = 0; i < n; i++) r += c[Math.floor(Math.random() * c.length)];
  return r;
}

function buildSkillItem(skill) {
  return {
    _id: randId(),
    name: skill.name,
    type: "skill",
    img: "icons/svg/book.svg",
    system: {
      rank: String(skill.rank),
      stat: skillStat(skill.name),
      xpCost: 0,
      description: ""
    },
    effects: [], folder: null, sort: 0, flags: {},
    ownership: { default: 0 }
  };
}

// ===================================================================
// ITEM RESOLVER — searches world items then compendiums
// ===================================================================

// Normalize a name for fuzzy matching: lowercase, strip punctuation
function normalizeName(s) {
  return (s || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}

// Strip parenthetical suffixes for a shorter lookup key
// e.g. "SHV-01 Gauss Rifle (Ball-Bearing Rounds - 3 clips)" → "SHV-01 Gauss Rifle"
function stripParens(s) {
  return s.replace(/\s*\([^)]*\)/g, "").trim();
}

async function findItemInWorld(name) {
  const norm = normalizeName(name);
  const short = normalizeName(stripParens(name));

  // 1. Exact match in world items
  let found = game.items.find(i => normalizeName(i.name) === norm);
  if (!found && short !== norm) {
    found = game.items.find(i => normalizeName(i.name) === short);
  }
  // 2. Partial match in world items (world item name is contained in search name)
  if (!found) {
    found = game.items.find(i => {
      const n = normalizeName(i.name);
      return norm.includes(n) || n.includes(norm) || short.includes(n) || n.includes(short);
    });
  }
  return found || null;
}

async function findItemInCompendiums(name) {
  const norm = normalizeName(name);
  const short = normalizeName(stripParens(name));

  for (const pack of game.packs) {
    // Only search Item packs
    if (pack.documentName !== "Item") continue;

    // Use the pack index for fast lookup (no need to load full documents)
    const index = pack.index.size ? pack.index : await pack.getIndex();

    // Try exact match first
    let entry = index.find(e => normalizeName(e.name) === norm);
    if (!entry && short !== norm) {
      entry = index.find(e => normalizeName(e.name) === short);
    }
    // Partial match
    if (!entry) {
      entry = index.find(e => {
        const n = normalizeName(e.name);
        return norm.includes(n) || n.includes(norm) || short.includes(n) || n.includes(short);
      });
    }

    if (entry) {
      // Load the full document
      try {
        const doc = await pack.getDocument(entry._id);
        if (doc) return doc;
      } catch(e) {
        console.warn(`SLA Importer | Could not load "${entry.name}" from pack "${pack.metadata.label}":`, e);
      }
    }
  }
  return null;
}

function cloneFoundItem(doc, originalName) {
  // Deep clone the item data and give it a fresh id
  const data = doc.toObject ? doc.toObject() : foundry.utils.deepClone(doc);
  data._id = randId();
  data.folder = null;
  data.sort = 0;
  data.ownership = { default: 0 };
  data.flags = data.flags || {};
  data.name = originalName;
  if (data.system) data.system.equipped = true;
  return data;
}

function buildFallbackEquipItem(name) {
  return {
    _id: randId(),
    name: name,
    type: "weapon",
    img: "icons/svg/sword.svg",
    system: {
      damage: "0", minDamage: "0", ad: 0,
      attackType: "melee",
      firingModes: {
        single:      { label:"Single",      active:true,  rounds:1,  recoil:0 },
        burst:       { label:"Burst",       active:false, rounds:3,  recoil:0 },
        auto:        { label:"Full-Auto",   active:false, rounds:10, recoil:0 },
        suppressive: { label:"Suppressive", active:false, rounds:20, recoil:0 }
      },
      range: "1.5m", maxAmmo: 0, ammo: 0,
      skill: "melee", weight: 0, price: 0, equipped: true, description: ""
    },
    effects: [], folder: null, sort: 0, flags: {},
    ownership: { default: 0 }
  };
}

async function resolveEquipItem(name) {
  // 1. World items
  let doc = await findItemInWorld(name);
  if (doc) {
    console.log(`SLA Importer | Found "${name}" in world items.`);
    return cloneFoundItem(doc, name);
  }
  // 2. Compendiums
  doc = await findItemInCompendiums(name);
  if (doc) {
    console.log(`SLA Importer | Found "${name}" in compendium.`);
    return cloneFoundItem(doc, name);
  }
  // 3. Fallback
  console.log(`SLA Importer | "${name}" not found — using generic item.`);
  return buildFallbackEquipItem(name);
}

async function buildActorData(f, folderId) {
  const skillItems = f.skills.map(s => buildSkillItem(s));
  const equipItems = await Promise.all(f.equipItems.map(e => resolveEquipItem(e)));

  const items = [...skillItems, ...equipItems];

  return {
    name: f.name,
    type: "npc",
    img: "icons/svg/mystery-man.svg",
    folder: folderId || null,
    system: {
      bio: { notes: f.notes },
      stats: {
        str:  { value: f.str },
        dex:  { value: f.dex },
        know: { value: f.know },
        conc: { value: f.conc },
        cha:  { value: f.cha },
        cool: { value: f.cool },
        init: { value: f.init },
        luck: { value: f.luck, max: f.luck },
        flux: { value: f.flux, max: f.flux }
      },
      hp: { value: f.hp, max: f.hp },
      wounds: {
        head: false, lArm: false, rArm: false,
        torso: false, lLeg: false, rLeg: false,
        penalty: 0, damageReduction: 0
      },
      conditions: {
        bleeding: false, burning: false, prone: false,
        stunned: false, immobile: false, critical: false, dead: false
      },
      armor: {
        pv: f.armorPV,
        resist: { value: f.armorResist, max: f.armorResist }
      },
      move: { closing: f.closing, rushing: f.rushing }
    },
    prototypeToken: {
      name: f.name,
      displayName: 0,
      actorLink: false,
      width: 1, height: 1,
      texture: {
        src: "icons/svg/mystery-man.svg",
        anchorX: 0.5, anchorY: 0.5,
        offsetX: 0, offsetY: 0,
        fit: "contain",
        scaleX: 1, scaleY: 1,
        rotation: 0, tint: "#ffffff", alphaThreshold: 0.75
      },
      disposition: -1,
      displayBars: 0,
      bar1: { attribute: "hp" },
      bar2: { attribute: "" },
      sight: { enabled: false },
      detectionModes: [],
      flags: {}
    },
    items,
    effects: [],
    flags: {},
    ownership: { default: 0 }
  };
}

// ===================================================================
// DIALOG HTML BUILDER
// ===================================================================
function buildDialogHTML() {
  const placeholder = [
    `Street Shiver`,
    `STR DEX KNOW CONC`,
    `2 2 2 1`,
    `CHA COOL LUCK Initiative`,
    `1 2 0 +3`,
    `Hit Points Closing Rushing`,
    `12 2 5`,
    `Skills`,
    `Detect: 1 Interrogate: 2`,
    `Melee Weapons: 2 Pistol: 1`,
    `Equipment`,
    `PP664.2 Body Blocker, SHV-01 Gauss Rifle (Ball-Bearing Rounds - 3 clips), Spit Pistol`
  ].join("\n");

  return `
<div class="sla-importer-body">

  <div class="sla-importer-header">
    <div>
      <div class="sla-importer-title">THREAT <em>IMPORTER</em></div>
    </div>
    <div class="sla-importer-meta">
      System: sla-industries<br>
      Type: Actor / NPC<br>
      Separate multiple NPCs with a blank line
    </div>
  </div>

  <div class="sla-format-hint">
    <strong>Block format:</strong>
    Name → stat headers + value rows → <strong>Skills</strong> section → <strong>Equipment</strong> section<br>
    <span style="opacity:.7">
      Stats: headers and values on consecutive lines, any grouping &nbsp;•&nbsp;
      Skills: <strong>Skill Name: rank</strong> (space or newline separated) &nbsp;•&nbsp;
      Equipment: comma-separated, parentheses respected &nbsp;•&nbsp;
      Armor: <strong>(PV: N, Resistance: N)</strong> → actor stats
    </span>
  </div>

  <div class="sla-controls">
    <div class="sla-controls-left">
      <span class="sla-label">Paste threat block(s) from the rulebooks — separate multiple NPCs with a blank line</span>
      <textarea id="sla-csv-input" class="sla-textarea"
        placeholder="${placeholder}"></textarea>
    </div>
    <div class="sla-controls-right" style="flex-direction:column;align-items:stretch;">
      <div class="sla-upload-zone" id="sla-upload-zone">
        <input type="file" id="sla-file-input" accept=".csv,.txt">
        <span style="font-size:14px">📄</span>
        <span class="sla-upload-label" id="sla-upload-label">Load .txt</span>
      </div>
      <div class="sla-folder-row" style="margin-top:6px;">
        <input type="checkbox" id="sla-use-folder" checked>
        <label for="sla-use-folder" style="cursor:pointer;">Folder:</label>
        <input type="text" id="sla-folder-name" value="Threats" placeholder="Threats">
      </div>
      <button class="sla-btn sla-btn-parse" id="sla-btn-parse">▶ Parse</button>
      <div class="sla-parse-status" id="sla-parse-status"></div>
    </div>
  </div>

  <div class="sla-table-wrap" id="sla-table-wrap">
    <div class="sla-empty-state">Paste a threat block from the rulebooks and click Parse</div>
  </div>

  <div class="sla-statusbar">
    <div class="sla-sdot" id="sla-sdot"></div>
    <span id="sla-status-text">No data loaded</span>
    <span style="flex:1"></span>
    <button class="sla-btn sla-btn-clear" id="sla-btn-clear">✕ Clear</button>
    <button class="sla-btn sla-btn-import" id="sla-btn-import" disabled>⬆ Import to Foundry</button>
  </div>

</div>`;
}

// ===================================================================
// TABLE RENDERER
// ===================================================================
function renderTable(parsed, container) {
  if (!parsed.length) {
    container.innerHTML = '<div class="sla-empty-state">Paste a threat block and click Parse</div>';
    return;
  }

  const esc = s => String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");

  const rows = parsed.map(f => {
    const stats = `STR${f.str} DEX${f.dex} KNW${f.know} CNC${f.conc} CHA${f.cha} COL${f.cool}`;
    const combat = `HP:${f.hp} INIT:+${f.init} C:${f.closing}/R:${f.rushing}` +
      (f.armorPV ? ` PV:${f.armorPV}` : "");
    const skillStr = f.skills.map(s => `${s.name}:${s.rank}`).join(", ") || "—";
    const equipStr = f.equipItems.join(", ") || "—";
    const notesShort = f.notes ? esc(f.notes).substring(0, 55) + (f.notes.length > 55 ? "…" : "") : "—";

    return `<tr>
      <td class="td-name">${esc(f.name)}</td>
      <td class="td-stats">${esc(stats)}<br><span style="color:#3cf0c5">${esc(combat)}</span></td>
      <td class="td-skills">${esc(skillStr)}</td>
      <td class="td-equip">${esc(equipStr)}</td>
      <td class="td-notes">${notesShort}</td>
    </tr>`;
  }).join("");

  container.innerHTML = `
    <table>
      <thead><tr>
        <th>Name</th><th>Stats / Combat</th><th>Skills</th><th>Equipment</th><th>Notes</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

// ===================================================================
// MAIN PROGRAM
// ===================================================================
class SLAThreatImporter {

  static ensureButtonVisible() {
    if (!game.user.isGM && !Actor.canUserCreate(game.user)) return;

    let parseButton = document.getElementById("sla-importer-btn");
    if (parseButton != null) return;

    const actorsPanel = document.getElementById("actors");
    const actorFooter = actorsPanel?.getElementsByClassName("directory-footer")[0];
    if (actorFooter) {
      console.log("SLA Importer | Creating Import Threats button.");

      parseButton = document.createElement("button");
      parseButton.innerHTML = `<i id="sla-importer-btn" class="fas fa-skull-crossbones"></i> Import Threats`;
      parseButton.onclick = ev => SLAThreatImporter.openImporter();

      const createEntityButton = actorFooter.getElementsByClassName("create-entity")[0];
      actorFooter.insertBefore(parseButton, createEntityButton);
    }
  }

  static openImporter(targetFolderId = null) {
    let parsed = [];

    const dialog = new Dialog({
      title: "SLA Industries — Threat Importer",
      content: buildDialogHTML(),
      buttons: {},
      render: (html) => {
        const root = html[0] || html;

        const csvInput    = root.querySelector("#sla-csv-input");
        const fileInput   = root.querySelector("#sla-file-input");
        const uploadZone  = root.querySelector("#sla-upload-zone");
        const uploadLabel = root.querySelector("#sla-upload-label");
        const btnParse    = root.querySelector("#sla-btn-parse");
        const btnImport   = root.querySelector("#sla-btn-import");
        const btnClear    = root.querySelector("#sla-btn-clear");
        const parseStatus = root.querySelector("#sla-parse-status");
        const tableWrap   = root.querySelector("#sla-table-wrap");
        const sdot        = root.querySelector("#sla-sdot");
        const statusText  = root.querySelector("#sla-status-text");
        const useFolderCk = root.querySelector("#sla-use-folder");
        const folderName  = root.querySelector("#sla-folder-name");

        // ── Helpers ──────────────────────────────
        const setStatus = (msg, cls = "") => {
          parseStatus.textContent = msg;
          parseStatus.className = "sla-parse-status" + (cls ? " " + cls : "");
        };

        const processCSV = (raw, src) => {
          parsed = SLABlockParser.parseText(raw);
          if (!parsed.length) {
            setStatus("No rows found", "err");
            sdot.className = "sla-sdot warn";
            statusText.textContent = "No data";
            btnImport.disabled = true;
            renderTable([], tableWrap);
            return;
          }
          renderTable(parsed, tableWrap);
          btnImport.disabled = false;
          sdot.className = "sla-sdot ok";
          statusText.textContent = `${parsed.length} creatures · ${src}`;
          setStatus(`✓ ${parsed.length} creatures parsed`, "ok");
        };

        // ── Parse button ─────────────────────────
        btnParse.addEventListener("click", () => {
          const raw = csvInput.value.trim();
          if (!raw) { setStatus("Nothing to parse", "err"); return; }
          processCSV(raw, "pasted text");
        });

        // ── File upload ──────────────────────────
        fileInput.addEventListener("change", (e) => {
          const file = e.target.files[0];
          if (!file) return;
          uploadLabel.textContent = file.name;
          uploadZone.classList.add("loaded");
          const reader = new FileReader();
          reader.onload = (ev) => {
            csvInput.value = ev.target.result;
            processCSV(ev.target.result, file.name);
          };
          reader.readAsText(file);
        });

        // ── Clear ─────────────────────────────────
        btnClear.addEventListener("click", () => {
          parsed = [];
          csvInput.value = "";
          uploadLabel.textContent = "Load .txt";
          uploadZone.classList.remove("loaded");
          fileInput.value = "";
          btnImport.disabled = true;
          setStatus("");
          sdot.className = "sla-sdot";
          statusText.textContent = "No data loaded";
          renderTable([], tableWrap);
        });

        // ── Import ────────────────────────────────
        btnImport.addEventListener("click", async () => {
          if (!parsed.length) return;

          btnImport.disabled = true;
          btnImport.textContent = "⏳ Importing...";

          try {
            // Resolve or create folder
            let folderId = targetFolderId;

            if (useFolderCk.checked) {
              const name = folderName.value.trim() || "Threats";
              let existing = game.folders.find(f => f.name === name && f.type === "Actor");
              if (!existing) {
                const created = await Folder.create({
                  name,
                  type: "Actor",
                  folder: targetFolderId || null,
                  color: "#8b3a00"
                });
                folderId = created?.id || null;
              } else {
                folderId = existing.id;
              }
            }

            let created = 0, failed = 0;
            for (const f of parsed) {
              try {
                const data = await buildActorData(f, folderId);
                await Actor.create(data);
                created++;
              } catch (err) {
                console.error(`SLA Importer | Failed to create "${f.name}":`, err);
                failed++;
              }
            }

            setStatus(`✓ ${created} actors created${failed ? ` · ⚠ ${failed} errors` : ""}`, "ok");
            statusText.textContent = `${created} created · ${failed} errors`;
            ui.notifications.info(`SLA Importer: ${created} threat(s) imported successfully!`);
            if (failed) ui.notifications.warn(`${failed} creature(s) failed — check browser console.`);

          } catch (err) {
            console.error("SLA Importer | Import error:", err);
            setStatus("Error during import", "err");
            ui.notifications.error("SLA Importer: Import failed. Check console.");
          } finally {
            btnImport.disabled = false;
            btnImport.textContent = "⬆ Import to Foundry";
          }
        });
      },
      close: () => {}
    }, {
      id: "sla-importer-dialog",
      width: 880,
      height: "auto",
      resizable: true
    });

    dialog.render(true);
  }
}

// ===================================================================
// FOUNDRY HOOKS
// ===================================================================
Hooks.on("renderSidebarTab", async (app, html) => {
  if (app.options.id == "actors") {
    SLAThreatImporter.ensureButtonVisible();
  }
});

Hooks.on("changeSidebarTab", async (app) => {
  if (app.id == "actors") {
    SLAThreatImporter.ensureButtonVisible();
  }
});

Hooks.on("renderActorDirectory", async (app, html) => {
  SLAThreatImporter.ensureButtonVisible();
});

Hooks.on("ready", () => {
  console.log("SLA Industries | Threat Importer ready.");
});
