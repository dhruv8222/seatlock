# Deploy SeatLock to AWS EC2

One small Ubuntu server runs the app in Docker. Nginx in front of it handles
HTTPS, and the database is MongoDB Atlas. Free HTTPS comes from Let's Encrypt
on an `sslip.io` name, so you don't need to buy a domain.

```
Browser ──HTTPS 443──▶ Nginx (on the server) ──HTTP──▶ 127.0.0.1:4000 app container ──▶ MongoDB Atlas
```

> **What it costs (rough, check before you start)**
>
> | Item | Rate | Per day |
> |---|---|---|
> | EC2 t3.small, On-Demand Linux | about $0.021–0.023 an hour, by region | **≈ $0.50–0.55** |
> | Elastic IP (any public IPv4, attached or not) | $0.005 an hour | **≈ $0.12** |
> | 20 GB gp3 disk (EBS) | about $0.08–0.09 per GB-month | **≈ $0.06** |
> | Data out to the internet | the first 100 GB a month are free | ≈ $0 |
> | **Total while it runs** | | **≈ $0.70 a day (≈ $21 a month)** |
>
> Credits are used up at about the same rate as this cost. A **stopped** instance
> stops the $0.50 but **not** the disk or the Elastic IP (≈ $0.18 a day). Only
> the teardown at the end brings it to $0.
> These are estimates, not quotes. Check your region on AWS's pages:
> [EC2 On-Demand](https://aws.amazon.com/ec2/pricing/on-demand/),
> [public IPv4 / VPC](https://aws.amazon.com/vpc/pricing/),
> [EBS](https://aws.amazon.com/ebs/pricing/), or the
> [AWS Pricing Calculator](https://calculator.aws/).

In the commands below, replace:

- `13.201.45.67` with your Elastic IP;
- `13-201-45-67.sslip.io` with the same IP with dashes plus `.sslip.io` (this is `DOMAIN`);
- `seatlock-key.pem` with the key pair file you download.

Never paste secrets into chats, issues or commits. They go only in `server/.env` on the server.

---

## 0. Before you start: a budget alert

1. In the AWS console, go to **Billing and Cost Management → Budgets → Create budget**.
2. Choose the **Monthly cost budget** template, set it to $10 (or whatever you're comfortable with), and enter your email.

*Why:* AWS doesn't stop charging when credits run out, but a budget emails you before it gets expensive.

## 1. Launch the EC2 instance

Go to **EC2 → Launch instance** and set:

| Setting | Value |
|---|---|
| Region | Asia Pacific (Mumbai) `ap-south-1`, or the region closest to your Atlas cluster |
| Name | `seatlock` |
| AMI | **Ubuntu Server 24.04 LTS** (64-bit x86) |
| Instance type | **t3.small** (2 vCPU, 2 GB RAM) |
| Key pair | Create new: `seatlock-key`, ED25519, `.pem`. Download it and keep it safe |
| Network settings | Create a security group (rules in step 2) |
| Storage | **20 GiB gp3** (the default 8 GiB fills up with Docker images) |

*Why:* t3.small is the smallest size that runs the app comfortably. Ubuntu LTS gets security updates until 2029. The region near your users and your database keeps it fast.

**Then allocate an Elastic IP:** go to **EC2 → Elastic IPs → Allocate**, then **Actions → Associate** it with the `seatlock` instance.

*Why:* without one, the public IP changes every time the instance stops and starts. That breaks the sslip.io name, the certificate, the Atlas allow-list and the Razorpay webhook all at once.

## 2. Security group (the firewall)

Inbound rules, and nothing else:

| Type | Port | Source | Why |
|---|---|---|---|
| SSH | 22 | **My IP** | Only you can log in to the server |
| HTTP | 80 | Anywhere (0.0.0.0/0, ::/0) | Let's Encrypt's check, and the redirect to HTTPS |
| HTTPS | 443 | Anywhere (0.0.0.0/0, ::/0) | The site itself |

**Never open 4000 or 27017.**

- Port 4000 would skip Nginx and HTTPS, and let anyone fake the `X-Forwarded-*` headers that Express trusts. The compose file also binds it to `127.0.0.1` only, as a second lock.
- 27017 is MongoDB. Atlas is reached over outbound connections, which need no inbound rule.

If your home IP changes later, edit the SSH rule to your new IP.

## 3. Log in with SSH

On your laptop:

```bash
chmod 400 ~/Downloads/seatlock-key.pem
ssh -i ~/Downloads/seatlock-key.pem ubuntu@13.201.45.67
```

*Why:* SSH refuses a key file other users can read. `ubuntu` is the default user on Ubuntu AMIs.

On the server, update the system first:

```bash
sudo apt-get update && sudo apt-get upgrade -y
```

## 4. Add 2 GB of swap

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h   # "Swap: 2.0Gi"
```

*Why:* building the React app inside Docker can briefly need more than 2 GB of RAM. Swap is disk used as spare memory, so the build slows down instead of being killed. The `fstab` line keeps the swap after a reboot.

## 5. Install Docker from Docker's official repository

```bash
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker ubuntu
exit
```

Then SSH in again and check:

```bash
docker run --rm hello-world
docker compose version
```

*Why:*

- Ubuntu's own `docker.io` package is older and has no `docker compose` plugin. Docker's repo has both, and the key file makes apt check that the packages really come from Docker.
- Joining the `docker` group lets you run `docker` without `sudo`. It only takes effect after logging in again.

(Docker's instructions, in case they change: https://docs.docker.com/engine/install/ubuntu/)

## 6. Get the code with a read-only deploy key

On the server:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/seatlock_deploy -N "" -C "seatlock-ec2"
cat ~/.ssh/seatlock_deploy.pub
```

On GitHub, go to the repo's **Settings → Deploy keys → Add deploy key**:

- Title: `seatlock-ec2`.
- Key: paste the `.pub` line.
- Leave **"Allow write access" unticked**.

Back on the server:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-seatlock
  HostName github.com
  User git
  IdentityFile ~/.ssh/seatlock_deploy
  IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config

ssh -T github-seatlock    # answer "yes" after checking the fingerprint (below)
git clone git@github-seatlock:dhruv8222/seatlock.git ~/seatlock
cd ~/seatlock
```

*Why:*

- A deploy key works for this one repo only, and read-only, so a stolen server can't push code or read your other repos. Your personal GitHub login never goes on the server.
- The `Host` alias makes git use this key for this repo.
- Check the fingerprint against https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints so you know you're really talking to GitHub.

## 7. Create the server's `.env`

```bash
cd ~/seatlock
cp server/.env.example server/.env
chmod 600 server/.env
openssl rand -hex 32     # copy this output for JWT_SECRET
nano server/.env
```

Fill in production values:

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `4000` |
| `MONGODB_URI` | Your Atlas connection string with the database name **`seatlock_prod`** before the `?`, e.g. `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/seatlock_prod?retryWrites=true&w=majority` |
| `JWT_SECRET` | The new `openssl` output. **Not** your local one |
| `SEED_ORGANIZER_*` | The first organizer's name, email and a **new** strong password |
| `PAYMENT_PROVIDER` | `razorpay` (or `simulated` for a demo without Razorpay) |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Your Razorpay **test mode** keys |
| `RAZORPAY_WEBHOOK_SECRET` | A new random string (`openssl rand -hex 24`). You'll type the same one in Razorpay in step 12 |

*Why:*

- `chmod 600` means only your user can read the file.
- A new `JWT_SECRET` means login tokens from your laptop don't work in production.
- A separate `seatlock_prod` database keeps test data and production data apart.
- The file is in `.gitignore` and `.dockerignore`, so it's never committed or built into the image. Docker reads it only when the container starts.

Tip: in Atlas, create a separate database user for production (**Database Access → Add New Database User**, "Read and write to any database" or only `seatlock_prod`). Then you can revoke it on its own later.

## 8. Allow the server in Atlas

In Atlas, go to **Network Access → Add IP Address**, enter `13.201.45.67/32`, and add a comment such as `seatlock-ec2`.

*Why:* Atlas blocks every IP that isn't on its list. `/32` means exactly this one address. Don't use `0.0.0.0/0` (anyone).

## 9. Start the app

```bash
cd ~/seatlock
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps      # wait for "(healthy)"
curl http://127.0.0.1:4000/api/health             # {"ok":true,"db":"up"}
```

The first build takes a few minutes.

*Why:*

- `-d` runs it in the background.
- `restart: unless-stopped` brings it back after a crash or a reboot.
- If health says `"db":"down"` or the container keeps restarting, check `docker compose -f docker-compose.prod.yml logs app`. It's usually the Atlas IP list (step 8) or a typo in `MONGODB_URI`.

## 10. Run the one-off scripts

```bash
docker compose -f docker-compose.prod.yml run --rm app npm run migrate:universities
docker compose -f docker-compose.prod.yml run --rm app npm run seed
```

*Why:*

- The migration creates the universities and their schools.
- The seed creates the first organizer from `SEED_ORGANIZER_*`.
- `run --rm` starts a temporary container from the same image with the same `.env`, then deletes it.
- Both are safe to run again.

After seeding, you can delete `SEED_ORGANIZER_PASSWORD` from `server/.env`.

## 11. Nginx and free HTTPS

**Install Nginx with the SeatLock config:**

```bash
sudo apt-get install -y nginx
DOMAIN=13-201-45-67.sslip.io
sudo cp ~/seatlock/deploy/nginx/seatlock.conf /etc/nginx/sites-available/seatlock
sudo sed -i "s/YOUR_DOMAIN/$DOMAIN/" /etc/nginx/sites-available/seatlock
sudo ln -s /etc/nginx/sites-available/seatlock /etc/nginx/sites-enabled/seatlock
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
curl -s http://$DOMAIN/api/health      # {"ok":true,"db":"up"}
```

*Why:*

- `sslip.io` is a free DNS service. `13-201-45-67.sslip.io` always resolves to `13.201.45.67`, so you get a real hostname, and Let's Encrypt can only issue certificates for hostnames.
- `nginx -t` checks the config before reloading, so a typo can't take the site down.

Logging in doesn't work yet over plain HTTP, because the login cookie is HTTPS-only. That's expected.

**Get the certificate:**

```bash
sudo snap install --classic certbot
sudo ln -sf /snap/bin/certbot /usr/bin/certbot

# Practice run against Let's Encrypt's test server (doesn't count against limits)
sudo certbot certonly --nginx --dry-run -d $DOMAIN

# The real certificate. Certbot adds the HTTPS block and the HTTP->HTTPS redirect.
sudo certbot --nginx -d $DOMAIN --redirect --agree-tos -m you@example.com
```

*Why:*

- The Nginx plugin proves to Let's Encrypt that you control the name, by answering a check on port 80, and then edits `/etc/nginx/sites-available/seatlock` for you.
- Snap is how Certbot's makers recommend installing it on Ubuntu, and it sets up automatic renewal.
- Use your real email, for expiry warnings.

**Test auto-renewal:**

```bash
sudo certbot renew --dry-run
systemctl list-timers | grep certbot    # the renewal timer is scheduled
```

*Why:* certificates last 90 days or less, and the timer renews them automatically. The dry run proves renewal will work, so you don't find out on the day it expires.

> **If Certbot says "too many certificates already issued for sslip.io"**:
> `sslip.io` is not on the Public Suffix List, so every sslip.io user in the
> world shares one Let's Encrypt limit (50 certificates a week). Use
> `13-201-45-67.nip.io` instead (the same idea, but a separate limit): run the
> `sed` line again with that name, reload Nginx, then repeat the Certbot steps.
> You can also wait a few days, or buy a cheap domain.
> Also, don't delete and re-issue the certificate over and over: the same name
> can only get 5 certificates a week.

**Open https://13-201-45-67.sslip.io**. You should see the padlock, and you can log in as the seeded organizer.

## 12. Point the Razorpay webhook at the server

In the Razorpay Dashboard (**Test mode**), go to **Account & Settings → Webhooks**, then add (or edit) a webhook:

- URL: `https://13-201-45-67.sslip.io/api/payments/webhook`
- Secret: the same value as `RAZORPAY_WEBHOOK_SECRET` in `server/.env`
- Events: `payment.captured`, `order.paid`, `payment.failed`

*Why:* Razorpay tells the server about payments directly, even if the buyer closes the tab, and the secret lets the server reject fake webhook calls. It needs a public HTTPS URL, which is why this step comes after the certificate.

**Smoke test:**

- Make a test booking with a Razorpay test card. It should show as confirmed.
- Under **Webhooks**, the delivery should show `200`.
- Open the same event in two browsers: holding a seat in one should show it held in the other immediately. That shows WebSockets work through Nginx.

## 13. Deploy an update

On your laptop, push to `main`. Then on the server:

```bash
~/seatlock/deploy/update.sh
```

It runs:

1. `git pull --ff-only`;
2. a rebuild and restart (`up -d --build`);
3. waits until `/api/health` answers;
4. deletes old images.

If the app isn't healthy within 60 seconds, it prints the last log lines and exits with an error.

*Why:*

- `--ff-only` refuses to merge, so a file edited by hand on the server can never quietly mix with your code.
- The old container keeps running until the new image has built. The site is only down for the few seconds of the restart.

**If you changed `server/.env`** (and no code), recreate the container so it reads the file again:

```bash
cd ~/seatlock && docker compose -f docker-compose.prod.yml up -d --force-recreate
```

**To go back to the previous version:**

```bash
git log --oneline -5
git checkout <older-commit>
docker compose -f docker-compose.prod.yml up -d --build
```

When you're ready to go forward again, run `git checkout main` and then `update.sh`.

## 14. Logs and health

```bash
cd ~/seatlock
docker compose -f docker-compose.prod.yml ps                 # "(healthy)"?
docker compose -f docker-compose.prod.yml logs -f --tail 100 app
curl -s http://127.0.0.1:4000/api/health                     # from the server
curl -s https://13-201-45-67.sslip.io/api/health             # through Nginx + HTTPS
sudo tail -f /var/log/nginx/access.log /var/log/nginx/error.log
df -h /  &&  free -h                                         # disk and memory
```

*Why:* `ps` shows Docker's own health check (it calls `/api/health` every 30 seconds). The app log shows errors. Comparing the two `curl`s tells you whether a problem is in the app or in Nginx/HTTPS. App logs are capped at 30 MB (`docker-compose.prod.yml`), so they can't fill the disk.

**Common problems:**

- **502 Bad Gateway:** Nginx is fine but the app isn't running. Check `ps` and the logs.
- **`"db":"down"`:** check the Atlas Network Access list and `MONGODB_URI`.
- **Login does nothing:** you're on `http://` instead of `https://`.

---

## TEARDOWN checklist: stop all charges

Do these **in order** and tick each one. Charges stop only when **all** of steps 1–4 are done. Check that the **AWS region selector (top right) is the region you deployed to** on every AWS page.

- [ ] **1. Terminate the instance.**
  - **EC2 → Instances →** select `seatlock` **→ Instance state → Terminate (delete) instance.**
  - Wait until it shows **Terminated**.
  - *Stop* is not enough: a stopped instance still pays for its disk and its IP.
- [ ] **2. Delete leftover disks.**
  - **EC2 → Elastic Block Store → Volumes.** Any volume showing **Available** (attached to nothing) still costs money. Select it, then **Actions → Delete volume**.
  - The root volume is usually deleted with the instance, but check.
  - **EC2 → Snapshots:** delete any you made.
- [ ] **3. Release the Elastic IP.**
  - **EC2 → Elastic IPs →** select it **→ Actions → Release Elastic IP addresses.**
  - Terminating the instance does **not** do this. An unattached Elastic IP keeps charging $0.005 an hour forever.
  - If it's still associated, first choose **Disassociate**, then **Release**.
- [ ] **4. Check that nothing else is left.**
  - **EC2 → Dashboard** should show 0 running instances, 0 volumes and 0 Elastic IPs in this region.
  - Optionally delete the `seatlock` security group and the `seatlock-key` key pair. They're free, but it's tidy.
- [ ] **5. Remove the server from Atlas.**
  - **Network Access →** delete the `13.201.45.67/32` entry. AWS may give that IP to someone else next.
  - If you made a production database user, delete it under **Database Access**.
  - Drop the `seatlock_prod` database if you don't need the data.
- [ ] **6. Remove the GitHub deploy key.** Go to the repo's **Settings → Deploy keys →** delete `seatlock-ec2`.
- [ ] **7. Remove the Razorpay webhook.** Under **Account & Settings → Webhooks**, delete the one pointing to the sslip.io URL, so Razorpay stops calling a dead address.
- [ ] **8. Check the bill.**
  - **Billing and Cost Management → Bills** (this month, by service) and **Cost Explorer**. EC2 and VPC (public IPv4) charges should stop growing from the next day. AWS bills with a delay of up to a day.
  - Look again **2–3 days later**.
  - **Budgets**: keep the alert from step 0. It will email you if anything was missed.
- [ ] **9. On your laptop:** delete `seatlock-key.pem` if you won't use it again.
