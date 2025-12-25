import dotenv from "dotenv";
dotenv.config();

(async () => {
  try {
    const mod: any = await import("./services/admin/admin.service");

    if (mod?.startAnnouncementScheduler) {
      await mod.startAnnouncementScheduler();
    }

    if (mod?.startEmailQueueWorker) {
      await mod.startEmailQueueWorker();
    }

    console.log("Background worker started successfully");
  } catch (err) {
    console.error("Worker failed to start:", err);
    process.exit(1);
  }
})();
