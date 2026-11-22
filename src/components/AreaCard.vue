<script setup>
import CardTitle from './CardTitle.vue';
import { useTakarStore } from '../composables/useTakarStore.js';
import { QUICK_AREAS } from '../data/options.js';
import { formatIDRNumber } from '../utils/format.js';

const { state, activeArea, strA, toggleArea, setCustomSubMode } = useTakarStore();

const isQuickActive = (val) => state.areaMode === 'quick' && state.quickAreaVal === val;
</script>

<template>
  <section id="luasArea" class="form-card">
    <CardTitle
      badge="A"
      title="Luas Area Penonton (A)"
      desc="Pilih ukuran cepat atau masukkan ukuran luas area efektif"
    />

    <!-- Pilihan cepat luas (klik untuk pilih, klik lagi untuk batal), tampilan sama dengan kartu kepadatan -->
    <div class="selection-grid area-options" role="radiogroup" aria-label="Luas area penonton">
      <div
        v-for="opt in QUICK_AREAS"
        :key="opt.value"
        class="select-card"
        :class="{ active: isQuickActive(opt.value) }"
        role="radio"
        :aria-checked="isQuickActive(opt.value)"
        tabindex="0"
        @click="toggleArea(opt.value)"
        @keydown.enter.prevent="toggleArea(opt.value)"
        @keydown.space.prevent="toggleArea(opt.value)"
      >
        <div class="select-indicator"></div>
        <div class="select-body">
          <div class="select-header">
            <span class="select-title">{{ formatIDRNumber(opt.value) }} m&sup2;</span>
          </div>
          <p class="select-note">{{ opt.note }}</p>
        </div>
      </div>
      <div
        class="select-card"
        :class="{ active: state.areaMode === 'custom' }"
        role="radio"
        :aria-checked="state.areaMode === 'custom'"
        tabindex="0"
        @click="toggleArea('custom')"
        @keydown.enter.prevent="toggleArea('custom')"
        @keydown.space.prevent="toggleArea('custom')"
      >
        <div class="select-indicator"></div>
        <div class="select-body">
          <div class="select-header">
            <span class="select-title">Ketik Sendiri &hellip;</span>
          </div>
          <p class="select-note">Masukkan panjang &times; lebar atau total luas lokasi</p>
        </div>
      </div>
    </div>

    <!-- Input manual luas (.custom-area-box tersembunyi secara default di CSS) -->
    <div class="custom-area-box" :style="{ display: state.areaMode === 'custom' ? 'block' : 'none' }">
      <div class="sub-toggle-tabs">
        <button
          type="button"
          class="sub-tab"
          :class="{ active: state.customSubMode === 'pl' }"
          @click="setCustomSubMode('pl')"
        >
          Panjang &times; Lebar
        </button>
        <button
          type="button"
          class="sub-tab"
          :class="{ active: state.customSubMode === 'total' }"
          @click="setCustomSubMode('total')"
        >
          Total Luas (m&sup2;)
        </button>
      </div>

      <div v-if="state.customSubMode === 'pl'" class="input-duo">
        <div class="field-item">
          <label for="inputPanjang">Panjang (meter)</label>
          <input
            id="inputPanjang"
            v-model="state.panjangInput"
            type="number"
            class="text-input"
            placeholder="0"
            min="1"
            step="1"
          >
        </div>
        <div class="field-item">
          <label for="inputLebar">Lebar (meter)</label>
          <input
            id="inputLebar"
            v-model="state.lebarInput"
            type="number"
            class="text-input"
            placeholder="0"
            min="1"
            step="1"
          >
        </div>
      </div>

      <div v-else class="input-single">
        <div class="field-item">
          <label for="inputTotalLuas">Total Luas Lokasi (m&sup2;)</label>
          <input
            id="inputTotalLuas"
            v-model="state.totalLuasInput"
            type="number"
            class="text-input"
            placeholder="0"
            min="1"
            step="10"
          >
        </div>
      </div>
    </div>

    <!-- Indikator luas terpilih -->
    <div class="active-val-banner">
      <span>Luas Lokasi Terhitung (A):</span>
      <strong>{{ activeArea !== null ? `${strA} m²` : 'Tidak dihitung / belum diisi' }}</strong>
    </div>
  </section>
</template>
