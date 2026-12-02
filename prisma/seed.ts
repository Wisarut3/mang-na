import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const demoUser = await prisma.user.upsert({
    where: { username: "demo" },
    update: {},
    create: {
      username: "demo",
      passwordHash: null,
    },
  });

  const sampleSeries = [
    {
      anilistId: 105778,
      title: "Chainsaw Man",
      coverUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx105778-euxXZEIfDY2u.png",
      totalVolumes: 11,
      status: "RELEASING",
      ownedVolumes: ["1", "2", "5", "11"],
    },
    {
      anilistId: 86769,
      title: "Kanojo de Ippai",
      coverUrl: "https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/56769-W0zZ37G82YZZ.jpg",
      totalVolumes: 14,
      status: "FINISHED",
      ownedVolumes: ["1", "3", "4", "14"],
    },
  ];

  for (const s of sampleSeries) {
    const series = await prisma.userSeries.upsert({
      where: {
        userId_anilistId: {
          userId: demoUser.id,
          anilistId: s.anilistId,
        },
      },
      update: {
        title: s.title,
        coverUrl: s.coverUrl,
      },
      create: {
        userId: demoUser.id,
        anilistId: s.anilistId,
        title: s.title,
        coverUrl: s.coverUrl,
        totalVolumes: s.totalVolumes,
        status: s.status,
      },
    });

    for (const vol of s.ownedVolumes) {
      await prisma.userOwnedVolume.upsert({
        where: {
          userSeriesId_volumeNumber: {
            userSeriesId: series.id,
            volumeNumber: vol,
          },
        },
        update: {},
        create: {
          userSeriesId: series.id,
          volumeNumber: vol,
        },
      });
    }
  }

  console.log("Seeded demo user with sample series and volumes.");
}

main()
  .catch((err) => {
    console.error("Error seeding database:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
