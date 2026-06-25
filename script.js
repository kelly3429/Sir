/* ===================================================================
   CUTTER-SANBORN NUMBER GENERATOR — using YOUR uploaded table
   ===================================================================
   This file contains NO Cutter-Sanborn table data. The table is loaded
   entirely from a JSON file you upload (built by you from your own
   office copy of the table). This file only implements the published
   RULES for how to use such a table, based on the official
   instructions:

   1. Find the longest fragment of the surname that exists in the
      table; use its letter+number. (Rule 1)
   2. If no exact fragment matches, use the PRECEDING entry in
      alphabetical order, not the following one. (Rule 2)
   3. If two authors collide on the same number, add a digit -- prefer
      "5" first since it leaves room on both sides for future
      insertions. (Rule 3)
   4. Numbers are read as a decimal/alphabetic sequence for shelving,
      not as plain integers. (Rule 4) -- relevant to sorting, not
      generation, so not implemented here but worth knowing.
   5. A work mark (lowercase letter from the title) distinguishes
      different titles by the same author. (Rule 5)
   6. Zero is never used in the table, so we never introduce one
      ourselves. (Rule 6)
   7. Names starting with Mc, M', or Mac are treated as if spelled
      "Mac". (Rule 7)
=================================================================== */

let cutterTable = null; // populated from the uploaded JSON file

/* ---------- Loading the user's table ---------- */
document.getElementById("tableFile").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (evt) {
    try {
      const data = JSON.parse(evt.target.result);
      if (typeof data !== "object" || Array.isArray(data)) {
        throw new Error("File must be a flat JSON object of \"Fragment\": number pairs.");
      }
      // Strip any "_comment" or non-numeric helper keys before use
      cutterTable = {};
      for (const key in data) {
        if (key.startsWith("_")) continue;
        if (typeof data[key] === "number") {
          cutterTable[key] = data[key];
        }
      }
      const count = Object.keys(cutterTable).length;
      document.getElementById("tableStatus").textContent =
        "Table loaded: " + count + " entries.";
      document.getElementById("generateBtn").disabled = false;
    } catch (err) {
      cutterTable = null;
      document.getElementById("tableStatus").textContent =
        "Could not load file: " + err.message;
      document.getElementById("generateBtn").disabled = true;
    }
  };
  reader.readAsText(file);
});

/* ===================================================================
   RULE 7: Mc / M' / Mac normalization
=================================================================== */
function normalizeMac(name) {
  // "McClellan" -> "MacClellan", "M'Clintock" -> "MacClintock"
  return name
    .replace(/^Mc/i, "Mac")
    .replace(/^M'/i, "Mac");
}

/* ===================================================================
   RULE 1 + RULE 2: longest-fragment match, falling back to the
   PRECEDING table entry (alphabetically) if no exact fragment exists.
=================================================================== */
function lookupCutter(rawName) {
  if (!cutterTable) return null;

  const name = normalizeMac(rawName.trim());
  if (!name) return null;

  // Sort table keys alphabetically once per lookup (could cache this
  // if performance ever mattered for very large tables).
  const keys = Object.keys(cutterTable).sort((a, b) =>
    a.toLowerCase().localeCompare(b.toLowerCase())
  );

  // Try longest possible fragment first: check if any table key is a
  // case-insensitive prefix-match candidate for this name, preferring
  // the longest such key (Rule 1).
  let bestKey = null;
  for (const key of keys) {
    const keyBase = key.split(",")[0].trim(); // ignore ", J" style suffixes for this pass
    if (name.toLowerCase().startsWith(keyBase.toLowerCase())) {
      if (!bestKey || keyBase.length > bestKey.length) {
        bestKey = key;
      }
    }
  }

  if (bestKey) {
    return { code: bestKey[0].toUpperCase() + cutterTable[bestKey], matchedKey: bestKey, exact: true };
  }

  // Rule 2: no fragment matched at all (rare if the table is complete) --
  // fall back to the alphabetically PRECEDING entry in the whole table.
  let preceding = null;
  for (const key of keys) {
    if (key.toLowerCase() < name.toLowerCase()) {
      preceding = key;
    } else {
      break;
    }
  }

  if (preceding) {
    return { code: preceding[0].toUpperCase() + cutterTable[preceding], matchedKey: preceding, exact: false };
  }

  return null; // name sorts before everything in the table
}

/* ===================================================================
   RULE 3: duplicate resolution -- prefer adding "5" first, since it
   leaves room on both sides for future interpolation.
=================================================================== */
function resolveDuplicate(baseCode, authorKey) {
  const log = loadLog();

  const existing = log.find(e => e.authorKey === authorKey);
  if (existing) {
    return { code: existing.cutter, reused: true };
  }

  if (!log.some(e => e.cutter === baseCode)) {
    return { code: baseCode, reused: false };
  }

  // Collision: try appending 5, then 2,3,4,6,7,8 (avoiding 1 and 9 as
  // the instructions recommend, since they'd force a 5th digit sooner).
  const tryOrder = ["5", "2", "3", "4", "6", "7", "8"];
  for (const digit of tryOrder) {
    const candidate = baseCode + digit;
    if (!log.some(e => e.cutter === candidate)) {
      return { code: candidate, reused: false };
    }
  }

  // Extremely unlikely fallback if all single digits are taken
  let counter = 1;
  let candidate = baseCode + "5" + counter;
  while (log.some(e => e.cutter === candidate)) {
    counter++;
    candidate = baseCode + "5" + counter;
  }
  return { code: candidate, reused: false };
}

/* ===================================================================
   RULE 5: work mark -- lowercase letter(s) from the title, appended
   after the number, to distinguish different works by the same author.
=================================================================== */
function workMark(title) {
  if (!title || !title.trim()) return "";
  const cleaned = title.trim().replace(/^(the|a|an)\s+/i, ""); // ignore leading articles
  return cleaned[0] ? cleaned[0].toLowerCase() : "";
}

/* ===================================================================
   LOCAL STORAGE "DATABASE"
=================================================================== */
const STORAGE_KEY = "cutterLibraryLog";

function loadLog() {
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw ? JSON.parse(raw) : [];
}

function saveLogArray(arr) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
}

function addEntry(entry) {
  const log = loadLog();
  log.push(entry);
  saveLogArray(log);
}

function deleteEntries(authorKeys) {
  let log = loadLog();
  log = log.filter(e => !authorKeys.includes(e.authorKey));
  saveLogArray(log);
}

function deleteAllEntries() {
  saveLogArray([]);
}

/* ===================================================================
   DOM / UI WIRING
=================================================================== */
let currentResult = null;

document.getElementById("generateBtn").addEventListener("click", () => {
  if (!cutterTable) {
    alert("Please upload your Cutter-Sanborn table JSON file first.");
    return;
  }

  const lastName = document.getElementById("lastName").value.trim();
  const firstName = document.getElementById("firstName").value.trim();
  const title = document.getElementById("title").value.trim();

  if (!lastName && !title) {
    alert("Please enter at least a last name or a title.");
    return;
  }

  const lookupName = lastName || title;
  const lookup = lookupCutter(lookupName);

  if (!lookup) {
    alert("No match found in your table for \"" + lookupName + "\". Check your table covers this range.");
    return;
  }

  const authorKey = (lastName + "|" + firstName).toLowerCase();
  const { code, reused } = resolveDuplicate(lookup.code, authorKey);
  const mark = workMark(title && lastName ? title : ""); // only add work mark if title is secondary to an author

  const fullCode = code + mark;

  currentResult = {
    authorKey,
    lastName,
    firstName,
    title,
    cutter: fullCode,
    date: new Date().toLocaleDateString()
  };

  const resultBar = document.getElementById("resultBar");
  resultBar.textContent = fullCode;
  document.getElementById("resultCard").style.display = "block";

  const note = document.getElementById("resultNote") || document.createElement("p");
  note.id = "resultNote";
  note.className = "hint";
  note.textContent = reused
    ? "Existing author — reused their number."
    : (lookup.exact
        ? "Matched table entry: \"" + lookup.matchedKey + "\""
        : "No exact fragment found — used preceding entry: \"" + lookup.matchedKey + "\" (per Rule 2).");
  document.getElementById("resultCard").appendChild(note);
});

document.getElementById("saveBtn").addEventListener("click", () => {
  if (!currentResult) return;

  const log = loadLog();
  const already = log.some(e => e.authorKey === currentResult.authorKey);
  if (already) {
    alert("This author is already in the log with this Cutter number.");
    return;
  }

  addEntry(currentResult);
  refreshHoldingsCount();
  alert("Saved: " + currentResult.cutter);
});

document.getElementById("newBtn").addEventListener("click", () => {
  document.getElementById("lastName").value = "";
  document.getElementById("firstName").value = "";
  document.getElementById("title").value = "";
  document.getElementById("resultCard").style.display = "none";
  const note = document.getElementById("resultNote");
  if (note) note.remove();
  currentResult = null;
  document.getElementById("lastName").focus();
});

/* ---------- Holdings preview / count ---------- */
function refreshHoldingsCount() {
  const log = loadLog();
  document.getElementById("holdingsCount").textContent =
    "Total entries: " + log.length;
}

function renderHoldingsTable() {
  const log = loadLog();
  const body = document.getElementById("holdingsBody");
  body.innerHTML = "";

  log.forEach(entry => {
    const row = document.createElement("tr");
    row.innerHTML = `
      <td><input type="checkbox" class="rowCheck" data-key="${entry.authorKey}"></td>
      <td>${entry.lastName || ""}${entry.firstName ? ", " + entry.firstName : ""}</td>
      <td>${entry.cutter}</td>
      <td>${entry.title || ""}</td>
      <td>${entry.date}</td>
    `;
    body.appendChild(row);
  });
}

document.getElementById("previewBtn").addEventListener("click", () => {
  const area = document.getElementById("previewArea");
  const showing = area.style.display === "block";
  if (showing) {
    area.style.display = "none";
  } else {
    renderHoldingsTable();
    area.style.display = "block";
  }
});

document.getElementById("selectAll").addEventListener("change", (e) => {
  document.querySelectorAll(".rowCheck").forEach(cb => {
    cb.checked = e.target.checked;
  });
});

/* ---------- Delete ---------- */
document.getElementById("deleteSelectedBtn").addEventListener("click", () => {
  const checked = document.querySelectorAll(".rowCheck:checked");
  if (checked.length === 0) {
    alert("No rows selected.");
    return;
  }
  if (!confirm("Delete " + checked.length + " selected entr" + (checked.length === 1 ? "y" : "ies") + "?")) return;

  const keys = Array.from(checked).map(cb => cb.dataset.key);
  deleteEntries(keys);
  renderHoldingsTable();
  refreshHoldingsCount();
});

document.getElementById("deleteAllBtn").addEventListener("click", () => {
  if (!confirm("This will permanently delete ALL holdings from this device. Continue?")) return;
  deleteAllEntries();
  renderHoldingsTable();
  refreshHoldingsCount();
});

/* ---------- Backup: export / import ---------- */
document.getElementById("exportBtn").addEventListener("click", () => {
  const log = loadLog();
  const blob = new Blob([JSON.stringify(log, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "cutter-library-backup-" + new Date().toISOString().slice(0,10) + ".json";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
});

document.getElementById("importBtn").addEventListener("click", () => {
  document.getElementById("importFile").click();
});

document.getElementById("importFile").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const imported = JSON.parse(evt.target.result);
      if (!Array.isArray(imported)) throw new Error("Invalid file format.");

      const merge = confirm(
        "Click OK to MERGE this backup with your current log.\n" +
        "Click Cancel to REPLACE your current log entirely with this backup."
      );

      if (merge) {
        const log = loadLog();
        imported.forEach(entry => {
          if (!log.some(e => e.authorKey === entry.authorKey)) {
            log.push(entry);
          }
        });
        saveLogArray(log);
      } else {
        saveLogArray(imported);
      }

      refreshHoldingsCount();
      renderHoldingsTable();
      alert("Backup imported successfully.");
    } catch (err) {
      alert("Could not read this file as a valid backup: " + err.message);
    }
  };
  reader.readAsText(file);
});

/* ---------- Init on page load ---------- */
refreshHoldingsCount();
