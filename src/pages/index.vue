<template>
  <div class="h-full w-full">
    <iframe ref="iframeRef" class="h-full w-full" src="https://shiny-semifreddo-68d2b1.netlify.app/scene3?dev=true" />
  </div>
</template>

<script setup lang="ts">
import {useTemplateRef} from 'vue';

const iframeRef = useTemplateRef('iframeRef');
const ready = ref(false);
onMounted(() => {
  if (!iframeRef.value)
    return;
  window.addEventListener('message', (event) => {
    if (event.data === 'mounted') {
      ready.value = true;
    }
  });
});
</script>

<style scoped></style>
