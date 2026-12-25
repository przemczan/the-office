# Servers

Covers: the Servers page (the Servers list beside the open Server, a list item per Server, Add a Server, the empty pane), an open Server's head, its Connection card, Installed apps here, the chat buttons, confirming a host key, a changed host key, removing a Server, the phone layout.

## Where it is

- Routes:
  - `/servers`: the list beside the [empty pane](#add-a-server), no Server open;
  - `/servers/$serverId`: an open Server;
  - `/servers/new`: the new form.
- `/settings/servers`, `/settings/servers/new` and `/settings/servers/$serverId` go to the same under `/servers`.
- Open it from the Servers item in the rail, on a phone from the More sheet ([shell.md](shell.md#rail)).
- The page title is "Servers"; its crumb is the count of Servers ("1 Server" or "N Servers") at `/servers`, "Add a Server" at the new form, else the open Server's name.
- A Server's apps are set up on their Project's page ([Installed apps](project-page.md#installed-apps)).

## Layout

- Two panes, as the [Projects page](projects.md#layout) has: the Servers list, a [side column](../4.1-ui-rules.md#list-and-details), and on its right the open Server, the new form or the empty pane.
- The list is a navigation landmark labelled "Servers"; the Project filter doesn't narrow it.
- The list's foot, always visible: **Add a Server** (plus icon).
- At a page width of 1224px and under, the list or the open Server shows, with "‹ All Servers" to go back.

## Server item

- The whole item is a link to the Server: a server icon, its name, and its address under it, with the port when it isn't 22.
- At its end, a badge for **Unreachable**, **Not confirmed** (its host key), **Host key changed** or, when it needs nothing, **Full access** (an app there has it).
- The open Server's item is tinted, with the accent bar.

## Add a Server

- **Add a Server**, at the list's foot and in the empty pane, goes to the new form.
- The empty pane: a server icon, the title "Open a Server from the list, or add one", the text "A Server is a machine The Office reaches over ssh. Adding one lets nothing in: The Office signs in only as an Installed app, once you run its setup." and **Add a Server**.
- The new form: a card **Add a Server** with **Name**, **Address**, **Port**, **Cancel** and **Add and read its host key**; foot: "Adding a Server lets nothing in: The Office signs in only as an Installed app, once you run its setup."
- Adding, saving and testing wait for the [connection test](../2.18-installed-apps.md#connection-test) to end, the form saying "Connecting to it…".
- Once added, the toast says "<Server> was added." and the Server opens.

## An open Server

- Its head: its name, its [state](../2.18-installed-apps.md#server-states) as a badge, **Full access** when an app there has it, its address and port, when it was tested, then **Ask <name>** ([Chat buttons](#chat-buttons)), **Test the connection**, and **Remove** last.
- **Remove** is disabled while an Installed app is on it, naming each with its Project: "2 Installed apps are on it: NotHomeAlone, home-server; NotUnreachable, home-server. Remove them first."
- **Unreachable** shows an alert under the head with which step failed and why, in plain words; a host key that still waits keeps its card.
- A card **Connection**: **Name** (hint "How The Office and Agents call it."), **Address** (hint "A host name or an IP address. Agents never see it."), **Port**, the confirmed host key's fingerprint, when it was confirmed and by whom; **Save** and **Discard**; foot: "A new address or port asks you to confirm the host key again."
  - A Server changed meanwhile shows everywhere the user hasn't changed, and Save sends it so; the user's own changes stay in the draft, also while a host key to confirm takes the card's place.
- A card **Installed apps here**: a row per app, with its Project's mark, a link to it, its Production or Test mark and its Full access mark, its health (the Server's state instead, unless Reachable) and version, the other apps there that reach it with Full access, and its [chat button](#chat-buttons); empty: "No Installed app is on it. Add one on its Project's page."

### Chat buttons

- They ask the holder of Looks after Servers and Installed apps, as [2.18 Asking about one](../2.18-installed-apps.md#asking-about-a-server-or-an-installed-app) says.
- **Ask <name>** (message icon) in the head asks about the Server; an icon button "Ask <name> about <app>" at the end of each row of Installed apps here asks about that app.
- Each opens the chat drawer on a new Thread, its message box starting with the [Mention](thread.md#mentions) for the user to type after.
- While nobody holds the duty, a note under the head says so once, "Nobody holds Looks after Servers and Installed apps, so it is yours meanwhile. Choose who in Settings › Duties.", and there are no buttons.
- While the holder's chat is off there are no buttons and no note.
- A Thread that can't be opened shows the alert "No new Thread" with why.

### Confirming its host key

- **Host key not confirmed** shows a card "Is this your Server?" in Connection's place: the fingerprint it answered with, the command that prints it on the Server, **They are the same** and **They differ**; foot: "Nothing signs in to it until you confirm."
  - **They differ** confirms nothing: it shows the alert "Don't confirm this host key", with **Compare again**, over the **Connection** card, whose address or port may be the mistake.
- **Host key changed** shows a card "Its host key changed": the confirmed and the new fingerprint side by side, the same command, **Confirm the new host key** (red outline) and "Not sure? Leave it: every app on it stays held.", above the **Connection** card.

### Removing it

- **Remove** opens a small window "Remove <Server>?": "The Office forgets its address and its host key. Nothing changes on the machine itself.", **Remove** (red) and **Close**.
- Once removed, the page goes to `/servers` and the toast says "<Server> was removed."

## States

- With no Server yet, the list's foot reads "No Server yet. Add a machine The Office can reach over ssh, then add it to a Project." above **Add a Server**.
- A failed read of the Servers shows the danger alert "The Servers can't be read" with the service's words.
- An address of no Server says "This Server isn't here any more."
- Phone (600px and under): the list shows alone at `/servers`; an open Server or the new form shows alone, with **Back to All Servers** in the top bar. Its fields and fingerprints stack, its inputs are 16px, and its form buttons are full width and at least 44px high.

## Domain facts

- A Server, its host key and its connection test: [2.18](../2.18-installed-apps.md#server).
- Adding, changing and removing a Server and confirming its host key are the users' alone, never an Office action: [2.18 Who may do what](../2.18-installed-apps.md#who-may-do-what).
- The duty: [2.2 Duties](../2.2-people.md#duties).
