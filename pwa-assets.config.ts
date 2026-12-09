import {
  defineConfig,
  minimal2023Preset,
} from "@vite-pwa/assets-generator/config";

export default defineConfig({
  headLinkOptions: {
    preset: "2023",
  },
  preset: {
    ...minimal2023Preset,
    maskable: {
      sizes: [512],
      resizeOptions: {
        background: "#09090b",
      },
      padding: 0.15,
    },
    apple: {
      sizes: [180],
      resizeOptions: {
        background: "#09090b",
      },
      padding: 0.12,
    },
  },
  images: ["public/icon.svg"],
});
