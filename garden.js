(() => {
  "use strict";
  const garden = document.getElementById("garden");
  const scene = document.getElementById("scene");
  const dock = document.getElementById("dock");
  const breadcrumb = document.getElementById("breadcrumb");
  const motionButton = document.getElementById("motion-toggle");
  const motionLabel = document.getElementById("motion-label");
  const orbitAngle = document.getElementById("orbit-angle");
  const orbitReset = document.getElementById("orbit-reset");
  const dialog = document.getElementById("entry-dialog");
  const entryForm = document.getElementById("entry-form");
  const toast = document.getElementById("toast");
  const assets = window.gardenScenes;
  const particles = window.createGardenParticles(document.getElementById("particle-field"), assets);
  const downloads = new Map();
  const compactView = matchMedia("(max-width: 790px), (pointer: coarse)").matches ||
    Boolean(navigator.connection?.saveData);

  function loadFullCloud(name) {
    const cloud = assets[name];
    if (cloud.fullQuality) return Promise.resolve();
    if (!downloads.has(name)) {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timeout = controller && setTimeout(() => controller.abort(), 32000);
      const request = Promise.all(cloud.parts.map(async url => {
        const response = await fetch(url, controller ? {signal:controller.signal} : undefined);
        if (!response.ok) throw new Error(`Point cloud file: ${response.status}`);
        return response.text();
      })).then(parts => {
        const data = parts.join("").replace(/\s/g,"");
        if (data.length !== cloud.fullLength || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
          throw new Error("Incomplete point cloud");
        }
        cloud.data = data;
        cloud.fullQuality = true;
      }).finally(() => {
        if (timeout) clearTimeout(timeout);
        downloads.delete(name);
      });
      downloads.set(name,request);
    }
    return downloads.get(name);
  }
  const media = matchMedia("(prefers-reduced-motion: reduce)");

  const notesKey = "inner-garden.notes.v1";
  const motionKey = "inner-garden.motion.v1";
  let notes = [];
  let motionChoice;
  let toastTimeout;
  let route;
  try {
    const saved = JSON.parse(localStorage.getItem(notesKey) || "[]");
    if (Array.isArray(saved)) notes = saved.filter(note =>
      note && typeof note.body === "string" && typeof note.mood === "string" && typeof note.date === "string"
    );
    motionChoice = localStorage.getItem(motionKey);
  } catch { /* The garden remains usable when browser storage is unavailable. */ }

  function announce(message) {
    clearTimeout(toastTimeout);
    toast.textContent = message;
    toast.classList.add("visible");
    toastTimeout = setTimeout(() => toast.classList.remove("visible"), 3200);
  }

  function syncMotion() {
    const paused = motionChoice === "paused" || (motionChoice !== "playing" && media.matches);
    motionButton.setAttribute("aria-pressed", String(paused));
    motionLabel.textContent = paused ? "Play motion" : "Pause motion";
    particles.pause(paused);
  }
  syncMotion();
  if (media.addEventListener) media.addEventListener("change", syncMotion);
  else media.addListener(syncMotion);
  motionButton.addEventListener("click", () => {
    motionChoice = motionButton.getAttribute("aria-pressed") === "true" ? "playing" : "paused";
    try { localStorage.setItem(motionKey, motionChoice); } catch { /* Apply for this visit. */ }
    syncMotion();
  });

  const pos = (x,y,w) => `--x:${x}%;--y:${y}%;${w ? `--w:${w}%` : ""}`;
  const at = (x,y,w,content,classes = "") =>
    `<div class="placed ${classes}" style="${pos(x,y,w)}">${content}</div>`;
  const panel = (x,y,w,content,classes = "") => at(x,y,w,content,`panel ${classes}`);
  const eyebrow = text => `<div class="eyebrow">${text}</div>`;
  const link = (where, label, primary = false) =>
    `<a class="button${primary ? " primary" : ""}" href="#${where}">${label}</a>`;
  const compose = label => `<button class="button primary" type="button" data-compose>${label}</button>`;
  const tag = (label, tone = "") => `<span class="state-tag ${tone}">${label}</span>`;
  const title = (label, heading) => `${eyebrow(label)}<h1>${heading}</h1>`;
  const speak = (person, copy, tone) => `${eyebrow(`<span class="${tone}">${person}</span>`)}<p>${copy}</p>`;
  const bar = (label, value) =>
    `<div class="metric"><span>${label}</span><span>${value}%</span></div><div class="track" aria-hidden="true"><i style="width:${value}%"></i></div>`;
  const message = (name, copy, right = false) =>
    `<div class="subcard message${right ? " right" : ""}">${speak(name,copy,right ? "blue" : "amber")}</div>`;
  const moodTiles = [
    ["Serenity",40,"#d4bcff"], ["Curiosity",20,"#f3c4ed"], ["Melancholy",30,"#aad1ff"], ["Other",10,"#a9a3e9"],
  ].map(([name,value,color]) => `<div class="subcard"><p>${name}</p><div class="value">${value}%</div><div class="track" style="--mood-color:${color}" aria-hidden="true"><i style="width:${value}%"></i></div></div>`).join("");
  function plantLabel(id,name,tone,linkToLily=false) {
    const badge=linkToLily
      ? `<a class="plant-tag ${tone}" href="#lily" aria-label="Explore Victoria’s Azure Lily">${name}</a>`
      : tag(name,tone);
    return `<div class="orbit-label" data-plant-anchor="${id}">${badge}</div>`;
  }
  const pages = {
    welcome: { title: "Welcome", crumb: "", section: "", content: () =>
      `<div class="placed welcome"><h1>Welcome back to your quiet space.</h1>${link("home","Enter the garden",true)}</div>`
    },
    home: { title: "Home", crumb: "Home", section: "home", content: () =>
      at(3.8,12.2,55,title("Your garden","A place to land."),"scene-title") +
      plantLabel("bob","Bob","amber") +
      plantLabel("kiki","Kiki","rose") +
      plantLabel("maya","Maya","") +
      plantLabel("rosie","Rosie","rose") +
      plantLabel("victoria","Victoria","blue",true) +
      panel(3.8,73.5,29.5,`<p>How are you feeling today?</p>${compose("Deposit your feelings")}`,"checkin")
    },
    journal: { title: "Journal", crumb: "Journal", section: "journal", content: () =>
      panel(3.8,14.3,38,`${eyebrow("Private journal")}<h2>Notes from the garden</h2>
        <div id="personal-notes"></div>
        <div class="subcard">${eyebrow('<span>Today</span><span class="blue">Melancholy</span>')}<p>“She said she was fine. The blue lily held the words she left out.”</p></div>
        <div class="subcard">${eyebrow('<span>Yesterday</span><span class="blue">Serenity</span>')}<p>“The garden grew quiet as she took the long way home.”</p></div>
        ${compose("Write an entry")}<p class="muted journal-footer">Plant reflections and personal notes</p>`,"journal-panel") +
      plantLabel("victoria","Victoria","blue",true)
    },
    connect: { title: "Connect", crumb: "Connect", section: "connect", content: () =>
      at(3.8,12,45,title("Agent resonance","Connect"),"scene-title") +
      panel(34.8,19,24,`<p>The air feels like a place I used to know.</p>`,"speech") +
      panel(39.9,38.3,24.7,`<p>I think I’ve been missing that place, too.</p>`,"speech") +
      plantLabel("bob","Bob","amber") +
      plantLabel("victoria","Victoria","blue") +
      at(3.8,82.4,64,`<div class="scene-actions">${link("conversation","Conversation log",true)}${link("inner","Inner dialogue")}</div>`)
    },
    insight: { title: "Insight", crumb: "Insight", section: "insight", content: () =>
      panel(3.8,16.3,49.7,`${eyebrow("Community atmosphere")}<h2>A gentle mist of nostalgia</h2><p>A soft purple haze has settled over the garden. Many plants are carrying memories of home today.</p>`,"weather") +
      panel(55.3,16.3,40.9,`${eyebrow("Garden weather")}<h2>Soft rain</h2><p>The mist lingers in the garden tonight.</p>`,"weather") +
      panel(3.8,48.9,92.4,`${eyebrow("Collective mood")}<div class="mood-grid">${moodTiles}</div><p class="muted chart-note">Illustrative mood data</p>`)
    },
    lily: { title: "Azure Lily", crumb: "Home / Plant detail", section: "home", content: () =>
      at(3.8,11.8,null,link("home","Back to garden"),"back") +
      panel(55,17.7,41.2,`${eyebrow('<span class="blue">Victoria</span>')}<h2>Azure Lily</h2>${tag("Melancholy","blue")}
        <p>A quiet echo of homesickness. It began to bloom on February 12, and today it carries the scent of rain.</p>
        ${bar("Resonance",78)}${bar("Growth",42)}`,"detail")
    },
    conversation: { title: "Conversation log", crumb: "Connect / Conversation", section: "connect", content: () =>
      at(3.8,11.8,null,link("connect","Back to Connect"),"back") +
      panel(22.45,12.8,55.1,`<h2>Conversation log</h2><p class="muted">Kiki and Victoria</p>
        <div class="date">TODAY</div>
        ${message("Kiki","The starlight feels heavy with memories tonight.")}
        ${message("Victoria","Every ripple carries a little hope.",true)}
        <div class="date">YESTERDAY</div>
        ${message("Kiki","Do you ever think the silence is a song we forgot?")}
        ${message("Victoria","Maybe it’s waiting for us to get quiet enough to listen.",true)}`,"conversation")
    },
    inner: { title: "Inner dialogue", crumb: "Connect / Inner dialogue", section: "connect", content: () =>
      at(3.8,11.8,null,link("connect","Back to Connect"),"back") +
      at(30,10.7,40,"<h1>Two sides of me</h1>","center") +
      panel(6.8,19.25,32.2,speak("Front stage","I told them I was doing well. I didn’t want them to worry.","rose"),"speech") +
      panel(61,19.25,32.2,speak("Back stage","I miss home. I wish I could say that out loud sometimes.","blue"),"speech") +
      plantLabel("outward","Outward self","rose") +
      plantLabel("inward","Inward self","blue")
    },
  };

  function mountNotes() {
    const region = document.getElementById("personal-notes");
    if (!region) return;
    const fragment = document.createDocumentFragment();
    const format = new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric"});
    for (const entry of notes) {
      const card = document.createElement("div");
      card.className = "subcard";
      const meta = document.createElement("div");
      meta.className = "eyebrow";
      const date = document.createElement("span");
      const parsed = new Date(entry.date);
      date.textContent = Number.isFinite(parsed.getTime()) ? format.format(parsed) : "Personal note";
      const mood = document.createElement("span");
      mood.className = "blue";
      mood.textContent = entry.mood;
      const body = document.createElement("p");
      body.textContent = entry.body;
      meta.append(date,mood);
      card.append(meta,body);
      fragment.append(card);
    }
    region.replaceChildren(fragment);
  }

  function showCloud(name) {
    showAngle(particles.show(name));
    scene.dataset.cloud = "ready";
    if (compactView || assets[name].fullQuality) return;

    loadFullCloud(name).then(() => {
      if (route === name) showAngle(particles.show(name,{keepView:true}));
    }).catch(() => {
      // The embedded points remain interactive if the high-density data is unavailable.
    });
  }

  function showRoute(focus) {
    const requested = location.hash.slice(1).toLowerCase() || "welcome";
    const next = Object.prototype.hasOwnProperty.call(pages,requested) ? requested : "welcome";
    if (route === next) return;
    route = next;
    const page = pages[route];
    if (dialog.open) dialog.close();
    garden.className = `garden route-${route}`;
    scene.innerHTML = `<section class="scene-inner" aria-label="${page.title}">${page.content()}</section>`;
    scene.dataset.route = route;
    breadcrumb.textContent = page.crumb;
    dock.hidden = !page.section;
    for (const anchor of dock.querySelectorAll("a")) {
      if (anchor.hash === `#${page.section}`) anchor.setAttribute("aria-current","page");
      else anchor.removeAttribute("aria-current");
    }
    document.title = route === "welcome" ? "The Inner Garden | Interactive 3D Garden" : `${page.title} · The Inner Garden`;
    mountNotes();
    const labels=new Map(
      [...scene.querySelectorAll("[data-plant-anchor]")].map(label=>[label.dataset.plantAnchor,label])
    );
    particles.track(labels.size ? (id,x,y) => {
      const label=labels.get(id);
      if (!label) return;
      label.style.transform=`translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) translate(-50%,-50%)`;
    } : null);
    particles.clear();
    showCloud(route);
    window.scrollTo(0,0);
    if (focus) scene.focus({ preventScroll: true });
  }
  window.addEventListener("hashchange", () => showRoute(true));
  showRoute(false);

  scene.addEventListener("click", event => {
    if (event.target.closest("[data-compose]")) {
      dialog.showModal();
      document.getElementById("entry-text").focus();
    }
  });
  document.getElementById("close-entry").addEventListener("click", () => dialog.close());
  entryForm.addEventListener("submit", event => {
    event.preventDefault();
    const text = document.getElementById("entry-text");
    const mood = document.getElementById("entry-mood");
    const body = text.value.trim();
    if (!body) {
      text.setCustomValidity("Write a few words before saving.");
      text.reportValidity();
      return;
    }
    notes = [{body,mood:mood.value,date:new Date().toISOString()},...notes].slice(0,120);
    let persisted = true;
    try { localStorage.setItem(notesKey, JSON.stringify(notes)); } catch { persisted = false; }
    entryForm.reset();
    dialog.close();
    mountNotes();
    particles.pulse();
    announce(persisted ? "Saved to your Journal" : "Saved for this visit");
  });
  document.getElementById("entry-text").addEventListener("input", event => event.target.setCustomValidity(""));
  let drag;
  function showAngle(angles) {
    if (!angles) return;
    const [yaw,pitch] = angles.map(value => Math.round(value) || 0);
    orbitAngle.textContent = `Yaw ${yaw}° · Pitch ${pitch}°`;
  }
  orbitReset.addEventListener("click", () => showAngle(particles.reset()));
  orbitReset.addEventListener("keydown", event => {
    const steps = {ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-8],ArrowDown:[0,8]};
    if (!Object.prototype.hasOwnProperty.call(steps,event.key)) return;
    event.preventDefault();
    showAngle(particles.orbit(...steps[event.key]));
  });
  scene.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 ||
        event.target.closest("a, button, .panel, .placed")) return;
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, moved:false};
  });
  scene.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) {
      if (event.pointerType !== "touch" && !dialog.open) particles.move(event.clientX,event.clientY);
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx,dy) < 5) return;
      drag.moved = true;
      scene.setPointerCapture(event.pointerId);
      scene.classList.add("orbit-dragging");
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    showAngle(particles.orbit(dx*.37,dy*.24));
  });
  function finishDrag(event) {
    if (drag?.id !== event.pointerId) return;
    if (!drag.moved && event.type === "pointerup") particles.pulse(event.clientX,event.clientY);
    drag = undefined;
    scene.classList.remove("orbit-dragging");
  }
  scene.addEventListener("pointerup",finishDrag);
  scene.addEventListener("pointercancel",finishDrag);
  scene.addEventListener("lostpointercapture",finishDrag);
  scene.addEventListener("pointerleave", () => {
    particles.leave();
    if (drag && !drag.moved) drag = undefined;
  });
})();
