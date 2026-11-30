export function HelpPanel({ onClose }: { onClose: () => void }) {
  return (
    <div className="panel help" role="dialog" aria-label="How to play">
      <h2>How to play</h2>
      <div className="cols">
        <section>
          <h3>Keyboard &amp; mouse</h3>
          <dl>
            <dt>W A S D</dt><dd>Move</dd>
            <dt>Mouse</dt><dd>Look (click the game to capture the mouse)</dd>
            <dt>F</dt><dd>Swap right/left hand (left hand = offhand: torches or blocks to place while holding a weapon)</dd>
            <dt>Space</dt><dd>Jump · swim up · double-tap to fly (creative)</dd>
            <dt>Shift</dt><dd>Sprint (uses stamina) · descend while flying</dd>
            <dt>Left click</dt><dd>Hold to mine · attack creatures</dd>
            <dt>Right click</dt><dd>Place block · eat · open Crafting Table / Fabricator · feed pets · aim sniper scope</dd>
            <dt>Middle click</dt><dd>Pick block (creative)</dd>
            <dt>1–9 / wheel</dt><dd>Select hotbar slot</dd>
            <dt>E</dt><dd>Inventory &amp; crafting</dd>
            <dt>V</dt><dd>First / third-person camera</dd>
            <dt>T</dt><dd>Chat (multiplayer)</dd>
            <dt>Y</dt><dd>Trade with players (multiplayer)</dd>
            <dt>Z / X / R</dt><dd>Exosuit abilities 1–3</dd>
            <dt>C</dt><dd>Slide (while sprinting)</dd>
            <dt>G</dt><dd>Suit Bay (suits, colours, ability ranks, weapon upgrades)</dd>
            <dt>Space in air</dt><dd>Double jump · hold against a wall to climb/mantle</dd>
            <dt>Sprint + jump along a wall</dt><dd>Wall run (jump again to kick off)</dd>
            <dt>Esc</dt><dd>Pause</dd>
          </dl>
        </section>
        <section>
          <h3>Touch (iPad / phone)</h3>
          <dl>
            <dt>Left stick</dt><dd>Move (push fully to sprint)</dd>
            <dt>Drag right side</dt><dd>Look around</dd>
            <dt>⛏ Mine</dt><dd>Hold to mine or attack</dd>
            <dt>▣ Place</dt><dd>Place / use / eat</dd>
            <dt>⤒ Jump</dt><dd>Jump · double-tap to fly in creative</dd>
            <dt>👁</dt><dd>Switch camera</dd>
            <dt>🎒</dt><dd>Inventory &amp; crafting</dd>
            <dt>⬢</dt><dd>Suit Bay</dd>
            <dt>Ability buttons</dt><dd>Tap the three icons above the hotbar</dd>
            <dt>⤵</dt><dd>Slide · jump in the air to double-jump</dd>
          </dl>
          <h3>Controller</h3>
          <dl>
            <dt>Left / right stick</dt><dd>Move / look · click left stick to toggle sprint</dd>
            <dt>A · B</dt><dd>Jump · slide (descend when flying, close menus)</dd>
            <dt>X · Y · RB</dt><dd>Abilities 1–3</dd>
            <dt>RT · LT</dt><dd>Attack / mine · use / place</dd>
            <dt>LB, D-pad ←/→</dt><dd>Hotbar</dd>
            <dt>D-pad ↑ / ↓</dt><dd>Inventory / camera</dd>
            <dt>Start · Back</dt><dd>Pause · Suit Bay</dd>
          </dl>
          <h3>Survival tips</h3>
          <ul>
            <li>Punch trees for logs → planks → a <b>Crafting Table</b> (2×2 of planks). Use it for the 3×3 grid: tools, swords, bow, arrows, kunai, bread.</li>
            <li>Arrange items in the grid in the recipe's shape — or tap <b>Fill</b> in the recipe book.</li>
            <li>A <b>Fabricator</b> (cobblestone, planks and coal around a table) smelts iron and builds advanced gear: photon sabers, guns, the rail sniper and droids.</li>
            <li>Break tall grass for plant fiber (bowstrings). Leaves sometimes drop apples; grazers drop meat — grill it at a Fabricator.</li>
            <li><b>Companions:</b> feed a vulpin meat or a grazer wheat to tame it. Build Rollo, Tinker or Sentry droids at a Fabricator and use them to deploy. Use/place on a companion to make it stay or follow.</li>
            <li>Till grass with a hoe, plant seeds, harvest wheat, bake bread.</li>
            <li>Scuttlers hunt at night on hostile worlds. Build shelter, place <b>torches</b> (coal on a stick) and Star Lamps. Holding a torch, lamp or photon saber lights the area around you.</li>
            <li>Health regenerates while you are well fed.</li>
            <li>Explore! Cabins, villages, watchtowers, ruins, pyramids, crashed ships, shrines, igloos and buried dungeons (look for a torch on a stone cairn) hide <b>loot chests</b> — break them to loot.</li>
            <li>Switch between <b>Survival</b> and <b>Creative</b> any time from the pause menu (single-player).</li>
            <li>Talk to Quartermaster Vex at the outpost for missions, trade and Operations.</li>
            <li>Shields absorb damage and recharge after 3 s out of combat. Abilities use energy.</li>
            <li>Brutes telegraph their charge (core flashes): dash aside, then hit them while stunned for double damage.</li>
            <li>Energy Cells power the Plasma Blaster and starship jumps.</li>
            <li>Starship: place it, look at it and use/Place to board. Steer by looking, climb above the clouds to reach orbit, Place to get out after landing.</li>
          </ul>
        </section>
      </div>
      <button className="btn primary" onClick={onClose}>Got it</button>
    </div>
  );
}
