import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildJetAirframe, JET_CATALOG } from '../jets/jetFactory.js';
import {
  buildJetOBJ,
  buildWorldOBJ,
  computeMeshStats,
  formatBytes,
  getJetExportPreviewStats,
  triggerFileDownload
} from '../export/objExporter.js';

export class HangarModal {
  constructor({ worldLayers, onSelectJet, onNotify, onToggleOpen }) {
    this.worldLayers = worldLayers;
    this.onSelectJet = onSelectJet;
    this.onNotify = onNotify;
    this.onToggleOpen = onToggleOpen;

    this.activeJetId = 'xf22';
    this.inspectedJetId = 'xf22';
    this.isOpen = false;

    this.modal = document.getElementById('export-modal');
    this.previewCanvas = document.getElementById('preview-canvas');
    this.previewTitle = document.getElementById('preview-jet-title');
    this.jetCardsList = document.getElementById('jet-cards-list');

    this.chkOcean = document.getElementById('opt-world-ocean');
    this.chkLandmarks = document.getElementById('opt-world-landmarks');
    this.chkNature = document.getElementById('opt-world-nature');
    this.chkClouds = document.getElementById('opt-world-clouds');
    this.chkMtl = document.getElementById('opt-include-mtl');

    this.statMeshes = document.getElementById('stat-world-meshes');
    this.statVerts = document.getElementById('stat-world-verts');
    this.statTris = document.getElementById('stat-world-tris');
    this.statSize = document.getElementById('stat-world-size');

    this.jetStats = new Map();
    for (const jet of JET_CATALOG) {
      this.jetStats.set(jet.id, getJetExportPreviewStats(jet.id));
    }

    this._initPreviewScene();
    this._bindEvents();
    this._renderJetCards();
    this.updateWorldStats();
  }

  _initPreviewScene() {
    this.previewRenderer = new THREE.WebGLRenderer({
      canvas: this.previewCanvas,
      antialias: true,
      alpha: true
    });
    this.previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.previewScene = new THREE.Scene();
    this.previewCamera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 200);
    this.previewCamera.position.set(14, 7.5, 16);

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.25);
    this.previewScene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(12, 18, 10);
    this.previewScene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-14, 6, -12);
    this.previewScene.add(rimLight);

    const grid = new THREE.GridHelper(28, 14, 0x38bdf8, 0x1e293b);
    grid.position.y = -2.2;
    this.previewScene.add(grid);

    this.previewHolder = new THREE.Group();
    this.previewScene.add(this.previewHolder);

    this.controls = new OrbitControls(this.previewCamera, this.previewCanvas);
    this.controls.enableDamping = true;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.6;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 38;

    this._loadPreviewJet(this.inspectedJetId);
  }

  _loadPreviewJet(jetId) {
    this.inspectedJetId = jetId;
    while (this.previewHolder.children.length > 0) {
      const old = this.previewHolder.children[0];
      this.previewHolder.remove(old);
      old.traverse((c) => {
        if (c.isMesh) {
          c.geometry?.dispose();
          if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
          else c.material?.dispose();
        }
      });
    }

    const { root } = buildJetAirframe(jetId);
    this.previewHolder.add(root);
    const spec = JET_CATALOG.find((j) => j.id === jetId);
    if (spec) this.previewTitle.textContent = spec.name;
    this._renderJetCards();
  }

  _bindEvents() {
    document.getElementById('btn-close-export').addEventListener('click', () => this.close());
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    for (const chk of [this.chkOcean, this.chkLandmarks, this.chkNature, this.chkClouds]) {
      chk.addEventListener('change', () => this.updateWorldStats());
    }

    document.getElementById('btn-download-world-obj').addEventListener('click', () => {
      this.downloadWorldOBJ();
    });

    document.getElementById('btn-download-all-jets').addEventListener('click', () => {
      this.downloadAllJetsSeparately();
    });
  }

  updateWorldStats() {
    const sources = [this.worldLayers.terrainMesh];
    if (this.chkOcean.checked) sources.push(this.worldLayers.oceanMesh);
    if (this.chkLandmarks.checked) {
      sources.push(
        this.worldLayers.airbaseGroup,
        this.worldLayers.bridgesGroup,
        this.worldLayers.cityGroup,
        this.worldLayers.carrierGroup,
        this.worldLayers.fleetGroup,
        this.worldLayers.outpostsGroup
      );
    }
    if (this.chkNature.checked) sources.push(this.worldLayers.natureGroup);
    if (this.chkClouds.checked) sources.push(this.worldLayers.cloudsGroup);

    const stats = computeMeshStats(sources);
    this.statMeshes.textContent = stats.meshes.toLocaleString();
    this.statVerts.textContent = stats.vertices.toLocaleString();
    this.statTris.textContent = stats.triangles.toLocaleString();
    this.statSize.textContent = `~${formatBytes(stats.estimatedBytes)}`;
  }

  _renderJetCards() {
    this.jetCardsList.innerHTML = '';
    for (const jet of JET_CATALOG) {
      const stats = this.jetStats.get(jet.id);
      const isActive = this.activeJetId === jet.id;
      const isInspected = this.inspectedJetId === jet.id;

      const card = document.createElement('div');
      card.className = `jet-card${isActive || isInspected ? ' selected' : ''}`;
      card.innerHTML = `
        <div class="jet-card-top">
          <div>
            <h4>${jet.name}</h4>
            <div class="jet-role">${jet.role}</div>
          </div>
          <span class="card-badge">${isActive ? 'ACTIVE AIRCRAFT' : 'READY'}</span>
        </div>
        <p>${jet.description}</p>
        <div class="jet-meta-row">
          <span>Parts: <b>${stats.meshes}</b></span>
          <span>Verts: <b>${stats.vertices.toLocaleString()}</b></span>
          <span>Tris: <b>${stats.triangles.toLocaleString()}</b></span>
          <span>OBJ: <b>~${formatBytes(stats.estimatedBytes)}</b></span>
        </div>
        <div class="jet-actions">
          <button class="btn-jet-fly ${isActive ? 'active' : ''}" data-action="fly" data-id="${jet.id}">
            ${isActive ? '✓ Flying Now' : '✈ Fly This Jet'}
          </button>
          <button class="btn-jet-inspect" data-action="inspect" data-id="${jet.id}">
            👁 3D Inspect
          </button>
          <button class="btn-jet-obj" data-action="export" data-id="${jet.id}">
            ⬇ Download .OBJ
          </button>
        </div>
      `;
      this.jetCardsList.appendChild(card);
    }

    this.jetCardsList.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.id;
        const action = btn.dataset.action;
        if (action === 'fly') {
          this.activeJetId = id;
          this.onSelectJet(id);
          this._loadPreviewJet(id);
          this.onNotify(`Switched aircraft to ${JET_CATALOG.find((j) => j.id === id)?.name}`);
        } else if (action === 'inspect') {
          this._loadPreviewJet(id);
        } else if (action === 'export') {
          this.downloadSingleJetOBJ(id);
        }
      });
    });
  }

  downloadWorldOBJ() {
    const btn = document.getElementById('btn-download-world-obj');
    const prevText = btn.textContent;
    btn.textContent = '⏳ Building World .OBJ...';
    btn.disabled = true;

    setTimeout(() => {
      try {
        const includeMtl = this.chkMtl.checked;
        const res = buildWorldOBJ(this.worldLayers, {
          includeOcean: this.chkOcean.checked,
          includeLandmarks: this.chkLandmarks.checked,
          includeNature: this.chkNature.checked,
          includeClouds: this.chkClouds.checked,
          includeMtlRef: includeMtl
        });
        triggerFileDownload(res.objContent, res.filename);
        if (includeMtl) {
          setTimeout(() => triggerFileDownload(res.mtlContent, res.mtlFilename), 220);
        }
        this.onNotify(
          `Downloaded ${res.filename} (${res.stats.triangles.toLocaleString()} tris, ${formatBytes(res.objContent.length)})`
        );
      } finally {
        btn.textContent = prevText;
        btn.disabled = false;
      }
    }, 30);
  }

  downloadSingleJetOBJ(jetId) {
    const includeMtl = this.chkMtl.checked;
    const res = buildJetOBJ(jetId, { includeMtlRef: includeMtl });
    triggerFileDownload(res.objContent, res.filename);
    if (includeMtl) {
      setTimeout(() => triggerFileDownload(res.mtlContent, res.mtlFilename), 220);
    }
    this.onNotify(
      `Downloaded ${res.filename} (${res.stats.meshes} parts, ${res.stats.triangles.toLocaleString()} tris)`
    );
  }

  downloadAllJetsSeparately() {
    const includeMtl = this.chkMtl.checked;
    let delay = 0;
    for (const jet of JET_CATALOG) {
      setTimeout(() => {
        const res = buildJetOBJ(jet.id, { includeMtlRef: includeMtl });
        triggerFileDownload(res.objContent, res.filename);
        if (includeMtl) {
          setTimeout(() => triggerFileDownload(res.mtlContent, res.mtlFilename), 140);
        }
      }, delay);
      delay += 340;
    }
    this.onNotify('Downloading 3 separate fighter jet .OBJ files...');
  }

  setActiveJet(jetId) {
    this.activeJetId = jetId;
    this._loadPreviewJet(jetId);
  }

  open() {
    this.isOpen = true;
    this.modal.classList.remove('hidden');
    this._resizePreview();
    this.updateWorldStats();
    this.onToggleOpen?.(true);
  }

  close() {
    this.isOpen = false;
    this.modal.classList.add('hidden');
    this.onToggleOpen?.(false);
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  _resizePreview() {
    const wrap = this.previewCanvas.parentElement;
    if (!wrap) return;
    const w = Math.max(200, wrap.clientWidth);
    const h = Math.max(150, wrap.clientHeight);
    this.previewRenderer.setSize(w, h, false);
    this.previewCamera.aspect = w / h;
    this.previewCamera.updateProjectionMatrix();
  }

  renderPreview() {
    if (!this.isOpen) return;
    this.controls.update();
    this.previewRenderer.render(this.previewScene, this.previewCamera);
  }
}
