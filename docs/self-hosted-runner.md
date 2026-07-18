# Setting Up a Self-Hosted Runner on the Device

The core trick of this framework: the device under test hosts its own GitHub Actions runner, so workflows execute *on the hardware*.

> ⚠️ A self-hosted runner effectively grants the repository root access to the device. Only attach runners from lab/test devices, keep the repository private while runners are attached, and never allow untrusted fork workflows to reach them.

## 1. Add a New Runner in GitHub

1. Navigate to: **Repository → Settings → Actions → Runners → "New self-hosted runner"**
2. Select **Linux** and the device's architecture (x64/ARM64)
3. Copy the download and configuration commands GitHub provides

## 2. Install and Configure the Runner

On the device:

```bash
mkdir actions-runner && cd actions-runner
# ...run the download + ./config.sh commands from the GitHub UI
```

During setup you'll be prompted for:

- **Runner group** → Enter (default group)
- **Runner name** → e.g., `device-lab-1`
- **Labels** → defaults `self-hosted, Linux, X64`; add a per-device label (e.g., `device-lab-1`) so workflows can pin to a specific box
- **Work folder** → Enter to accept `_work`

Start it interactively to verify:

```bash
./run.sh
# √ Connected to GitHub
# Listening for Jobs...
```

## 3. Run as a Service (recommended)

```bash
cd actions-runner
sudo ./svc.sh install
sudo ./svc.sh start
sudo ./svc.sh status
```

The runner now survives reboots and terminal disconnects.

## 4. Target the Runner from a Workflow

```yaml
jobs:
  tests:
    runs-on: [self-hosted, device-lab-1]
    container:
      image: node:20-slim
      options: >-
        --privileged
        --pid=host
        -v /var/run/docker.sock:/var/run/docker.sock
        -v /home/device:/home/device
        -v /opt/device:/opt/device
```

- `self-hosted` ensures the job never lands on a GitHub-hosted runner
- the device label pins the job to a specific box
- the `container:` block is what gives tests privileged access to the device (Docker socket, host mounts, `nsenter` via `--pid=host --privileged`)

## 5. Runner Requirements on the Device

- Docker installed, with the runner user in the `docker` group
- Node.js 20+ (for the runner itself; tests run in the container)
- Enough disk for workflow workspaces and Playwright browsers (~1–2 GB)

## 6. Removing a Runner

```bash
sudo ./svc.sh stop
sudo ./svc.sh uninstall
./config.sh remove --token <TOKEN>
```

Then delete it in **Settings → Actions → Runners**.

## Troubleshooting

**Runner offline**
- `sudo ./svc.sh status` / `sudo ./svc.sh restart`
- check disk and memory: `df -h`, `free -h`

**Job never picks up the runner**
- labels in the workflow must match the runner's labels exactly
- the runner may be busy with another job — one runner processes one job at a time

**Docker permission errors in the job**
- the runner user needs access to `/var/run/docker.sock` (add to `docker` group, restart the service)
