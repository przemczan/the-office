# The SMB test server the SMB storage adapter's tests run against (apps/service/docs/testing.md):
# Samba reached only from this network, its shares in memory, its user a plain test value.
FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0
RUN apt-get update \
  && apt-get install -y --no-install-recommends samba smbclient \
  && rm -rf /var/lib/apt/lists/*
COPY smb.conf /etc/samba/smb.conf
RUN useradd --no-create-home --shell /usr/sbin/nologin office-test \
  && printf 'office-test-secret\noffice-test-secret\n' | smbpasswd -s -a office-test
COPY --chmod=0755 start.sh /usr/local/bin/start-samba
CMD ["/usr/local/bin/start-samba"]
