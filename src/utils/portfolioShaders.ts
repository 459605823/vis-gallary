export const coverVertex = /* glsl */ `
  uniform vec2 cardSize;
  uniform vec2 expandedSize;
  uniform float coverY;
  uniform float velocity;
  uniform float progress;
  uniform float staggerAmount;
  uniform float viewportHeight;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    float start = (1.0 - uv.x) * (1.0 - uv.y) * 0.8 * staggerAmount;
    float reveal = smoothstep(start, 1.0, progress);
    vec2 size = mix(cardSize, expandedSize, reveal);
    vec2 center = vec2(0.0, coverY * (1.0 - reveal));
    vec3 point = vec3(position.xy * size + center, 0.0);

    point.y += sin(uv.x * 3.14159) * velocity * 1.2;
    point.z += cos(point.y / viewportHeight * 3.14159) * abs(velocity) * 1.6;
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
  }
`;

export const coverFragment = /* glsl */ `
  uniform sampler2D uTexture;
  uniform vec2 cardSize;
  uniform vec2 expandedSize;
  uniform vec2 mediaSize;
  uniform float opacity;
  uniform float progress;
  varying vec2 vUv;

  void main() {
    vec2 size = mix(cardSize, expandedSize, progress);
    float frameAspect = size.x / size.y;
    float imageAspect = mediaSize.x / max(mediaSize.y, 1.0);
    vec2 crop = vec2(min(frameAspect / imageAspect, 1.0), min(imageAspect / frameAspect, 1.0));
    vec2 imageUv = (vUv - 0.5) * crop + 0.5;
    vec2 corner = abs((vUv - 0.5) * size) - size * 0.5 + 9.0;
    float distance = length(max(corner, 0.0)) + min(max(corner.x, corner.y), 0.0) - 9.0;
    float shape = 1.0 - smoothstep(-0.8, 0.8, distance);
    if (shape <= 0.0) discard;
    gl_FragColor = vec4(texture2D(uTexture, imageUv).rgb, shape * opacity);
  }
`;

export const galleryPostFragment = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 viewport;
  uniform vec4 ripples[5];
  uniform float chromaticShift;
  uniform float edgeMask;
  varying vec2 vUv;

  void main() {
    vec2 uv = vUv;
    for (int i = 0; i < 5; i++) {
      if (ripples[i].w <= 0.0) continue;

      vec2 offset = (vUv - ripples[i].xy) * viewport;
      float distance = length(offset);
      float age = ripples[i].z;
      float radius = age * 235.0;
      float band = (distance - radius) / 19.0;
      float ring = exp(-band * band);
      float wave = sin((distance - radius) * 0.18) * ring * ripples[i].w;
      uv += offset / max(distance, 1.0) * wave * 10.0 / viewport;
    }

    vec2 shift = vec2(chromaticShift, chromaticShift * 0.23);
    vec4 center = texture2D(tDiffuse, uv);
    vec3 color = vec3(
      texture2D(tDiffuse, uv + shift).r,
      center.g,
      texture2D(tDiffuse, uv - shift).b
    );
    float edge = smoothstep(0.0, 0.23, min(vUv.y, 1.0 - vUv.y));
    gl_FragColor = vec4(color, center.a) * mix(1.0, edge, edgeMask);
  }
`;
