# Deploy SeatLock to Microsoft Azure

One small Ubuntu VM runs the app in Docker. Nginx in front of it handles HTTPS,
and the database is MongoDB Atlas. Free HTTPS comes from Let's Encrypt on the
VM's free Azure DNS name, so you don't need to buy a domain.

```
Browser ──HTTPS 443──▶ Nginx (on the VM) ──HTTP──▶ 127.0.0.1:4000 app container ──▶ MongoDB Atlas
```

Everything you create on Azure goes into **one resource group, `seatlock-rg`**.
Tearing it down later is one step: delete the group.

> **How fast it uses your Azure for Students credit (rough, check before you start)**
>
> Azure for Students gives $100 of credit to use within 12 months, with no
> credit card. When the credit runs out, Azure disables the subscription
> rather than charging you, unless you choose to upgrade to pay-as-you-go.
>
> | Item | Rough rate | Per day |
> |---|---|---|
> | VM Standard_B2s (2 vCPU, 4 GB), running | about $0.04–0.05 an hour | **≈ $1.00–1.20** |
> | (fallback) Standard_B1ms (1 vCPU, 2 GB), running | about $0.02–0.025 an hour | ≈ $0.50–0.60 |
> | Static Standard public IP (charged even while the VM is off) | about $0.005 an hour | **≈ $0.12** |
> | 30 GiB Standard SSD OS disk (charged even while the VM is off) | about $2.5 a month | **≈ $0.08** |
> | **B2s running all day** | | **≈ $1.20–1.40 a day** (the $100 lasts about 2½ months) |
> | **VM deallocated** (disk + IP only) | | **≈ $0.20 a day** |
>
> Auto-shutdown (step 13) stops the VM's own charge overnight. Only deleting
> the resource group brings it to $0.
> These are estimates (US list prices; Central India may differ a little).
> Check them in the [Azure Pricing Calculator](https://azure.microsoft.com/en-us/pricing/calculator/)
> with region Central India, or on the
> [Linux VM pricing page](https://azure.microsoft.com/en-us/pricing/details/virtual-machines/linux/).

In the commands below, replace:

- `seatlock-dhruv` with the DNS name label you choose in step 4;
- `seatlock-dhruv.centralindia.cloudapp.azure.com` with the full name (`DOMAIN`);
- `20.193.10.20` with your VM's static public IP.

Never paste secrets into chats, issues or commits. They go only in `server/.env` on the server.

---

## 1. Make an SSH key on your Mac

```bash
ssh-keygen -t ed25519 -f ~/.ssh/seatlock_azure -C "seatlock-azure"
cat ~/.ssh/seatlock_azure.pub      # you'll paste this line into Azure
```

When it asks, choose a passphrase.

*Why:* the VM will accept only this key, not passwords, so guessing passwords is useless. The private key (`seatlock_azure`, without `.pub`) never leaves your Mac. Only the `.pub` half goes to Azure.

## 2. Create the resource group

In the [Azure portal](https://portal.azure.com), go to **Resource groups → Create** and set:

- Subscription: **Azure for Students**
- Name: **`seatlock-rg`**
- Region: **(Asia Pacific) Central India**

Then click **Review + create → Create**.

*Why:*

- A resource group is a folder for Azure resources. The VM, its disk, network card, IP and firewall all go in here, so deleting the group deletes all of them.
- Central India is close to your users, and to an Atlas cluster in Mumbai.

If Azure says your subscription isn't allowed to use that region (Azure for Students sometimes limits regions), pick one it allows, such as South India. Use the same region for everything below. The DNS name then becomes `<label>.<region>.cloudapp.azure.com`.

## 3. Create the VM

Go to **Virtual machines → Create → Azure virtual machine**.

**Basics:**

| Setting | Value |
|---|---|
| Resource group | `seatlock-rg` |
| Virtual machine name | `seatlock-vm` |
| Region | Central India |
| Availability options | No infrastructure redundancy required |
| Image | **Ubuntu Server 24.04 LTS - x64 Gen2** |
| Size | **Standard_B2s** ("See all sizes" if it isn't listed). If B2s isn't available, use **Standard_B1ms** and don't skip the swap in step 6 |
| Authentication type | **SSH public key** |
| Username | `azureuser` |
| SSH public key source | **Use existing public key**: paste the line from step 1 |
| Public inbound ports | Allow selected ports: **SSH (22), HTTP (80), HTTPS (443)** (you'll lock SSH down in step 5) |

**Disks:**

- OS disk type: **Standard SSD (locally-redundant storage)**.
- Tick **Delete with VM**.

**Networking:**

- Public IP: **Create new**. Leave it as Standard SKU (Standard IPs are always static).
- Tick **Delete public IP and NIC when VM is deleted**.

Then click **Review + create → Create**.

*Why:*

- B2s has 4 GB of RAM, enough to build the React app and run the server. B1ms has 2 GB, so it needs swap for the build.
- Ubuntu LTS gets security updates until 2029.
- Standard SSD costs less of your credit than Premium, and is plenty fast for one small app.
- "Delete with VM" means no disk or IP is left over to keep charging.

## 4. Static IP and a DNS name

Open the VM, then click its **Public IP address** (it opens the IP resource). Go to **Settings → Configuration** and check that:

- **Assignment: Static**;
- **DNS name label: `seatlock-dhruv`** (lowercase letters, digits and dashes; it must be unique in the region).

Click **Save**. The **Overview** now shows:

- the IP address (`20.193.10.20` in this guide);
- the DNS name (`seatlock-dhruv.centralindia.cloudapp.azure.com`).

*Why:*

- A static IP doesn't change when the VM stops and starts, so the Atlas allow-list keeps working.
- The DNS name label gives you a free real hostname. Let's Encrypt only issues certificates for hostnames, so you need one for HTTPS, and Razorpay needs an HTTPS URL for its webhook.

## 5. Network security group (the firewall)

Open the VM and go to **Networking → Network settings**. In the inbound port rules, **edit the SSH rule**:

- Source: **My IP address**;
- then **Save**.

The rules you should end up with:

| Port | Source | Why |
|---|---|---|
| 22 (SSH) | **My IP address** only | Only you can log in to the VM |
| 80 (HTTP) | Any | Let's Encrypt's check, and the redirect to HTTPS |
| 443 (HTTPS) | Any | The site itself |

Azure's built-in rules below them (`AllowVnetInBound`, `AllowAzureLoadBalancerInBound`, `DenyAllInBound`) stay. `DenyAllInBound` blocks everything else.

**Never add rules for 4000 or 27017.**

- Port 4000 would skip Nginx and HTTPS, and let anyone fake the `X-Forwarded-*` headers that Express trusts. The compose file also binds it to `127.0.0.1` only, as a second lock.
- 27017 is MongoDB. Atlas is reached over outbound connections, which need no inbound rule.

If your home IP changes later, edit the SSH rule again, using "My IP address" from the new place.

## 6. Log in, update, and add swap

From your Mac:

```bash
ssh -i ~/.ssh/seatlock_azure azureuser@seatlock-dhruv.centralindia.cloudapp.azure.com
```

The first time, SSH asks you to confirm the server. Answer `yes`.

On the VM, update the system first:

```bash
sudo apt-get update && sudo apt-get upgrade -y
```

Then add 2 GB of swap. **Required on B1ms**, a cheap safety net on B2s:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h   # "Swap: 2.0Gi"
```

*Why:*

- Updates install security fixes released since the image was made.
- Building the React app inside Docker can briefly need more memory than a small VM has. Swap is disk used as spare memory, so the build slows down instead of being killed.
- The `fstab` line keeps the swap after a reboot.

## 7. Install Docker from Docker's official repository

```bash
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker "$USER"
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
- Docker starts automatically when the VM boots, and `restart: unless-stopped` then starts the app.

(Docker's instructions, in case they change: https://docs.docker.com/engine/install/ubuntu/)

## 8. Get the code with a read-only deploy key

On the VM:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/seatlock_deploy -N "" -C "seatlock-azure-vm"
cat ~/.ssh/seatlock_deploy.pub
```

On GitHub, go to the repo's **Settings → Deploy keys → Add deploy key**:

- Title: `seatlock-azure-vm`.
- Key: paste the `.pub` line.
- Leave **"Allow write access" unticked**.

Back on the VM:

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

- A deploy key works for this one repo only, and read-only, so a stolen server can't push code or read your other repos. Your personal GitHub login never goes on the VM.
- This key is separate from your Mac's key in step 1. It lives only on the VM, so it has no passphrase, so `git pull` can run unattended.
- The `Host` alias makes git use this key for this repo.
- Check the fingerprint against https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints so you know you're really talking to GitHub.

## 9. Create the server's `.env`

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
| `RAZORPAY_WEBHOOK_SECRET` | A new random string (`openssl rand -hex 24`). You'll type the same one in Razorpay in step 15 |

*Why:*

- `chmod 600` means only your user can read the file.
- A new `JWT_SECRET` means login tokens from your laptop don't work in production.
- A separate `seatlock_prod` database keeps test data and production data apart.
- The file is in `.gitignore` and `.dockerignore`, so it's never committed or built into the image. Docker reads it only when the container starts.

Tip: in Atlas, create a separate database user for production (**Database Access → Add New Database User**, "Read and write to any database" or only `seatlock_prod`). Then you can revoke it on its own later.

## 10. Allow the VM in Atlas

In Atlas, go to **Network Access → Add IP Address**, enter `20.193.10.20/32` (your VM's static IP), and add a comment such as `seatlock-azure-vm`.

*Why:* Atlas blocks every IP that isn't on its list. `/32` means exactly this one address. Don't use `0.0.0.0/0` (anyone). The IP is static (step 4), so this entry keeps working after the VM stops and starts.

## 11. Start the app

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
- If health says `"db":"down"` or the container keeps restarting, check `docker compose -f docker-compose.prod.yml logs app`. It's usually the Atlas IP list (step 10) or a typo in `MONGODB_URI`.

## 12. Run the one-off scripts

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

## 13. Auto-shutdown, and stop vs deallocate

Open the VM, go to **Operations → Auto-shutdown**, and set:

- **On**, at a time such as **23:00**;
- time zone **(UTC+05:30) Chennai, Kolkata, Mumbai, New Delhi**;
- optionally, an email notification.

Then **Save**. Start the VM again with **Start** on its Overview page. The IP and DNS name stay the same, and Docker brings the app back up by itself.

The two kinds of "stopped" are billed differently:

| How it was stopped | Status in the portal | VM charge |
|---|---|---|
| **Stop** button in the portal, or `az vm deallocate` | **Stopped (deallocated)** | **None** (the disk and the static IP still cost a little) |
| `sudo shutdown now` from inside the VM | **Stopped** | **Still charged at the full rate** |

*Why:* a VM that nobody uses at night still uses credit. When it's *deallocated*, Azure frees the hardware and stops charging for it. When it's only *stopped*, the hardware stays reserved for you, so you keep paying.

**Always stop from the portal**, never by shutting down from inside. After the first automatic shutdown, check that the status says **Stopped (deallocated)**. If it only says **Stopped**, click **Stop** once more in the portal.

## 14. Nginx and free HTTPS

**Install Nginx with the SeatLock config:**

```bash
sudo apt-get install -y nginx
DOMAIN=seatlock-dhruv.centralindia.cloudapp.azure.com
sudo cp ~/seatlock/deploy/nginx/seatlock.conf /etc/nginx/sites-available/seatlock
sudo sed -i "s/YOUR_DOMAIN/$DOMAIN/" /etc/nginx/sites-available/seatlock
sudo ln -s /etc/nginx/sites-available/seatlock /etc/nginx/sites-enabled/seatlock
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
curl -s http://$DOMAIN/api/health      # {"ok":true,"db":"up"}
```

*Why:*

- `server_name` must match the hostname, so Certbot knows which block to add HTTPS to.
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

- The Nginx plugin proves to Let's Encrypt that you control the name, by answering a check on port 80 (that's why port 80 is open), and then edits `/etc/nginx/sites-available/seatlock` for you.
- Snap is how Certbot's makers recommend installing it on Ubuntu, and it sets up automatic renewal.
- Use your real email, for expiry warnings.

**Test auto-renewal:**

```bash
sudo certbot renew --dry-run
systemctl list-timers | grep certbot    # the renewal timer is scheduled
```

*Why:* certificates last 90 days or less, and the timer renews them automatically. The dry run proves renewal will work, so you don't find out on the day it expires.

Renewal only works while the VM is running, but certificates are renewed weeks before they expire, so nightly auto-shutdown is fine.

> **If Certbot says "too many certificates already issued for cloudapp.azure.com"**:
> `cloudapp.azure.com` is not on the Public Suffix List, so every Azure DNS
> name in the world shares one Let's Encrypt limit (50 certificates a week).
> Wait a day and try again, since the limit refills gradually. If it keeps
> failing, the fix is a domain of your own (a cheap one, or a free one from the
> GitHub Student Developer Pack), pointed at the static IP.
> Also, don't delete and re-issue the certificate over and over: the same name
> can only get 5 certificates a week.

**Open https://seatlock-dhruv.centralindia.cloudapp.azure.com**. You should see the padlock, and you can log in as the seeded organizer.

## 15. Point the Razorpay webhook at the server

In the Razorpay Dashboard (**Test mode**), go to **Account & Settings → Webhooks**, then add (or edit) a webhook:

- URL: `https://seatlock-dhruv.centralindia.cloudapp.azure.com/api/payments/webhook`
- Secret: the same value as `RAZORPAY_WEBHOOK_SECRET` in `server/.env`
- Events: `payment.captured`, `order.paid`, `payment.failed`

*Why:* Razorpay tells the server about payments directly, even if the buyer closes the tab, and the secret lets the server reject fake webhook calls. It needs a public HTTPS URL, which is why this step comes after the certificate.

While the VM is deallocated, Razorpay's webhook calls fail and are retried later. The browser's own payment callback also confirms bookings, so test payments only while the VM is running.

**Smoke test:**

- Make a test booking with a Razorpay test card. It should show as confirmed.
- Under **Webhooks**, the delivery should show `200`.
- Open the same event in two browsers: holding a seat in one should show it held in the other immediately. That shows WebSockets work through Nginx.

## 16. Deploy an update

On your laptop, push to `main`. Then on the VM:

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

- `--ff-only` refuses to merge, so a file edited by hand on the VM can never quietly mix with your code.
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

## 17. Logs and health

```bash
cd ~/seatlock
docker compose -f docker-compose.prod.yml ps                 # "(healthy)"?
docker compose -f docker-compose.prod.yml logs -f --tail 100 app
curl -s http://127.0.0.1:4000/api/health                     # from the VM
curl -s https://seatlock-dhruv.centralindia.cloudapp.azure.com/api/health   # through Nginx + HTTPS
sudo tail -f /var/log/nginx/access.log /var/log/nginx/error.log
df -h /  &&  free -h                                         # disk and memory
```

*Why:* `ps` shows Docker's own health check (it calls `/api/health` every 30 seconds). The app log shows errors. Comparing the two `curl`s tells you whether a problem is in the app or in Nginx/HTTPS. App logs are capped at 30 MB (`docker-compose.prod.yml`), so they can't fill the disk.

**Common problems:**

- **502 Bad Gateway:** Nginx is fine but the app isn't running. Check `ps` and the logs.
- **`"db":"down"`:** check the Atlas Network Access list and `MONGODB_URI`.
- **Login does nothing:** you're on `http://` instead of `https://`.
- **SSH times out:** your home IP changed. Edit the SSH rule (step 5).

## 18. Check your credit usage

Check this once a week, and after any change:

- **Remaining credit:** in the Azure portal, search for **Education** and open its **Overview**, which shows the credit left and the days remaining. Another route is **Subscriptions → Azure for Students → Overview**. You can also use https://www.microsoftazuresponsorships.com/Balance, signed in with the same account. Microsoft moves these pages around now and then; if one doesn't show the balance, try the next.
- **What is using it:** go to **Cost Management + Billing → Cost Management → Cost analysis** and set the scope to **`seatlock-rg`**. Group by **Resource** to see the VM, disk and IP separately. Costs show up with a delay of up to a day.
- **Check that the VM isn't running when you don't need it:** under **Virtual machines**, the status should say **Stopped (deallocated)**.

*Why:* the credit is all you have, and a forgotten running VM is the most common way to lose it. If it runs out, Azure disables the subscription, and your site stops until you renew or upgrade.

---

## TEARDOWN checklist: stop all credit use

Do these **in order** and tick each one.

- [ ] **1. Delete the resource group.**
  - In the Azure portal, go to **Resource groups → `seatlock-rg` → Delete resource group**.
  - Type `seatlock-rg` to confirm, then click **Delete**.
  - Wait for the notification "Deleted resource group seatlock-rg". It can take a few minutes.

  This deletes **everything** inside it: the VM, its disk, the network card, the static public IP (its DNS name is freed), the network security group and the virtual network. Credit use stops here.
- [ ] **2. Check that nothing is left.**
  - **Resource groups:** `seatlock-rg` is gone.
  - **All resources:** nothing named `seatlock-…` remains.
  - Azure may have created a `NetworkWatcherRG` group by itself when the network was made. It costs nothing on its own, and you can delete it too if you made nothing else.
- [ ] **3. Remove the VM's IP from Atlas.**
  - **Network Access →** delete the `20.193.10.20/32` entry (`seatlock-azure-vm`). Azure will give that IP to someone else next.
  - If you made a production database user, delete it under **Database Access**.
  - Drop the `seatlock_prod` database if you don't need the data.
- [ ] **4. Remove the GitHub deploy key.** Go to the repo's **Settings → Deploy keys →** delete `seatlock-azure-vm`. That key's private half was on the deleted VM.
- [ ] **5. Remove the Razorpay webhook.** Under **Account & Settings → Webhooks**, delete the one pointing to `…cloudapp.azure.com`, so Razorpay stops calling a dead address.
- [ ] **6. Check your credits.**
  - In **Education → Overview** (or the sponsorship balance page), check the remaining credit.
  - In **Cost analysis**, set the scope to the **Azure for Students** subscription: daily costs should drop to $0 from the day after.
  - Look again **2–3 days later**, because costs show up with a delay.
- [ ] **7. On your Mac (optional):**
  - Delete `~/.ssh/seatlock_azure` and `~/.ssh/seatlock_azure.pub` if you won't use them again.
  - Forget the old server: `ssh-keygen -R seatlock-dhruv.centralindia.cloudapp.azure.com`.
