import type { APIRoute } from "astro";
import { join } from "node:path";
import sharp from "sharp";
import { games } from "../../data/games";

export const prerender = true;

export function getStaticPaths() {
  return games
    .filter((game) => game.screenshot)
    .map((game) => ({
      params: {
        shot: game.screenshot!.replace(/^\/images\//, "").replace(/\.png$/, ""),
      },
    }));
}

export const GET: APIRoute = async ({ params }) => {
  const shot = params.shot as string;
  const webp = await sharp(join(process.cwd(), "public/images", `${shot}.png`))
    .webp({ quality: 80 })
    .toBuffer();
  return new Response(new Uint8Array(webp), {
    headers: { "content-type": "image/webp" },
  });
};
