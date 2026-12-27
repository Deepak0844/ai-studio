-- The look a channel's films are made in: the New video form opens with it, so films of one channel look like one channel.
alter table youtube_channels add column if not exists look text check (look is null or char_length(look) between 1 and 40);
