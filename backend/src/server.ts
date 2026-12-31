import {dispatch} from "./services/betaAlerts";
import { prisma } from "./lib/prisma";
import { startArchiveCleanup } from "./services/listingRetention";
import {sendBuyerMail} from "./services/buyerOrderMail";
import {sendQueued} from "./services/sellerMail";
import { checkMode } from "./services/mode";
import "dotenv/config";

import app from "./app";

const PORT = process.env.PORT || 5000;

checkMode()
  .then(() =>
    app.listen(PORT, () => {
      startArchiveCleanup(prisma);
      setInterval(dispatch,30000).unref();
      setInterval(sendQueued,60000).unref();
      setInterval(sendBuyerMail,60000).unref();
      console.log(`CampusMart backend running on http://localhost:${PORT}`);
    }),
  )
  .catch(() => {
    console.error(
      "Wallet environment or DB check failed. Review configuration and migration.",
    );
    process.exit(1);
  });
