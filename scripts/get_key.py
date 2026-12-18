import json
d = json.load(open("/var/lib/docker/volumes/magpie-config/_data/magpie/caller-keys.json"))
for x in d:
    print(x.get("name"), "|", x.get("id"), "|", x.get("secret"))
