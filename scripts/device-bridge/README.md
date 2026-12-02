# Device bridge

For machines that cannot push to the internet, this small program runs on **any PC in your office network**. Every minute it reads the new punches from the
machine and sends them to the portal. It works with ZKTeco / eSSL / Biomax machines (TCP port 4370).

```bash
cd scripts/device-bridge
npm install node-zklib
PORTAL_URL=https://your-portal.onrender.com \
DEVICE_KEY=nxd_xxxxxxxx \          # from Admin → Attendance devices → Register a machine
DEVICE_IP=192.168.1.201 \          # the machine's IP address on your office network
node zk-bridge.mjs
```

- The machine's **user ID must equal the employee code** in the portal (for example `NX1001`).
- Punches are sent in batches and the portal ignores repeats, so it is safe to restart the bridge at any time.
- To run it all the time on Windows, add it as a Scheduled Task ("at log on", restart on failure). The Automation worker's `install_worker.ps1` is a good template.
- Other brands: anything that can produce `employee code + time` can call `POST /api/devices/punches` directly (see the Admin page for the format).
