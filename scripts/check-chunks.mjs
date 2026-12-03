import https from "node:https";

function get(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        let body = "";
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, body, headers: res.headers }),
        );
      })
      .on("error", reject);
  });
}

const home = await get("https://mission-control-universe.vercel.app/");
const chunks = [
  ...home.body.matchAll(/\/_next\/static\/chunks\/[^"']+/g),
].map((match) => match[0]);
const unique = [...new Set(chunks)];
console.log(`home ${home.status} chunks ${unique.length}`);
for (const chunk of unique) {
  const result = await get(
    `https://mission-control-universe.vercel.app${chunk}`,
  );
  console.log(`${result.status} ${chunk}`);
}
