<template>
  <div class="h-full w-full">
    <iframe ref="iframeRef" class="h-full w-full" src="https://shiny-semifreddo-68d2b1.netlify.app/scene3?dev=true" />
  </div>
</template>

<script setup lang="ts">
import {useTemplateRef} from 'vue';

const iframeRef = useTemplateRef('iframeRef');

onMounted(() => {
  if (!iframeRef.value)
    return;
  const iframeWindow = iframeRef.value.contentWindow;
  window.addEventListener('message', (event) => {
    console.log(event.data);
  });
  setTimeout(() => {
    iframeWindow?.postMessage({alert: '肺部'}, '*');
  }, 10000);
});
</script>

<style scoped></style>
