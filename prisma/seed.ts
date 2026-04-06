import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  // Check if test user already exists
  const existingUser = await prisma.user.findUnique({
    where: { email: "test@example.com" },
  });

  if (existingUser) {
    console.log("ℹ️  Test user already exists");
    return;
  }

  // Create test user
  const hashedPassword = await bcrypt.hash("password", 10);
  
  await prisma.user.create({
    data: {
      name: "Test User",
      email: "test@example.com",
      password: hashedPassword,
      role: "admin",
    },
  });

  console.log("✅ Test user created:");
  console.log("   Email: test@example.com");
  console.log("   Password: password");
}

main()
  .catch((e) => {
    console.error("Error creating test user:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
